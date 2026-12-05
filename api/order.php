<?php
// POST api/order.php  -> place an order at the cashier
require __DIR__ . '/../includes/config.php';
require __DIR__ . '/../includes/loyalty.php';
require __DIR__ . '/../includes/account.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_out(['error' => 'POST only'], 405);
if (is_admin()) json_out(['error' => 'Staff are logged in as admin and cannot buy. Log out first.'], 403);

$customerId = require_customer();           // only logged-in customers can buy
$in      = json_in();
$name    = trim($in['name'] ?? '');
$phone   = trim($in['phone'] ?? '');
$address = trim($in['address'] ?? '');
$method  = $in['payment'] ?? '';
$items   = $in['items'] ?? [];
$walletAdd = round((float)($in['wallet_add'] ?? 0), 2);     // "please add $20 to my card" at the cashier
if ($walletAdd < 0 || $walletAdd > TOPUP_MAX) json_out(['error' => 'You can add $0 to $' . TOPUP_MAX . ' to your card.'], 422);
if ($walletAdd > 0 && $method === 'wallet') json_out(['error' => 'Pay in cash or with Whish to add money to your card.'], 422);
$cashGiven = isset($in['cash_given']) && $in['cash_given'] !== '' ? round((float)$in['cash_given'], 2) : null;
$usePts  = !empty($in['use_points']);

if ($name === '' || $phone === '' || $address === '') json_out(['error' => 'Please fill name, phone and address.'], 422);
if (!in_array($method, ['cod', 'whish', 'wallet'], true))       json_out(['error' => 'Choose a payment method.'], 422);
if (!is_array($items) || !$items)                     json_out(['error' => 'Your cart is empty.'], 422);

$whishPhone = null; $whishRef = null;
if ($method === 'whish') {
    $whishPhone = trim($in['whish_phone'] ?? '');
    $whishRef   = trim($in['whish_ref'] ?? '');
    if ($whishPhone === '' || $whishRef === '') json_out(['error' => 'Enter your Whish number and the transfer reference.'], 422);
}

$pdo = db();
$pdo->beginTransaction();
try {
    $get   = $pdo->prepare('SELECT * FROM products WHERE id = ? FOR UPDATE');
    $lines = [];
    $subtotal = 0;

    foreach ($items as $it) {
        $id  = (int)($it['id'] ?? 0);
        $qty = (int)($it['qty'] ?? 0);
        if ($id <= 0 || $qty <= 0) continue;

        $get->execute([$id]);
        $row = $get->fetch();
        if (!$row) throw new RuntimeException('A product in your cart no longer exists.');
        $p = decorate_product($row);
        if ($p['expired'])        throw new RuntimeException("{$p['name']} is expired and was removed.");
        if ($p['stock'] < $qty)   throw new RuntimeException("Only {$p['stock']} left of {$p['name']}.");

        // Price is always recalculated on the server (sale included).
        $lines[]   = [$p, $qty];
        $subtotal += $p['final_price'] * $qty;
    }
    if (!$lines) throw new RuntimeException('Your cart is empty.');
    $subtotal = round($subtotal, 2);

    // ----- loyalty card: your account IS your J&A card -----
    $ptsUsed = 0; $ptsDiscount = 0.0; $ptsEarned = 0;
    $card = card_info($pdo, $customerId);
    if (!$card) throw new RuntimeException('Your account was not found. Log in again.');
    {
        if ($usePts) {
            // spend whole dollars only, never more than the bill
            $maxDollars  = min(intdiv($card['points'], POINTS_PER_DOLLAR_OFF), (int)floor($subtotal));
            $ptsUsed     = $maxDollars * POINTS_PER_DOLLAR_OFF;
            $ptsDiscount = (float)$maxDollars;
        }
    }
    $total = round($subtotal - $ptsDiscount, 2);
    $ptsEarned = (int)floor($total * POINTS_PER_DOLLAR * $card['multiplier']);

    // ----- cash on delivery: the change goes to your wallet (you give $100 for $99 -> $1 in the wallet) -----
    $change = 0.0;
    $toPay = round($total + $walletAdd, 2);           // the goods + the money for your card
    if ($method === 'cod' && $cashGiven !== null) {
        if ($cashGiven < $toPay) throw new RuntimeException('The cash you give must be at least ' . CURRENCY . number_format($toPay, 2) . '.');
        if ($cashGiven > $toPay + 500) throw new RuntimeException('That is too much cash for this order.');
        $change = round($cashGiven - $toPay, 2);
    } else $cashGiven = null;

    $pdo->prepare('INSERT INTO orders (customer_id, customer_name, phone, address, payment_method, whish_phone, whish_ref,
                                       subtotal, points_used, points_discount, points_earned, total, cash_given, change_to_wallet, wallet_topup, status)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$card['id'], $name, $phone, $address, $method, $whishPhone, $whishRef,
                   $subtotal, $ptsUsed, $ptsDiscount, $ptsEarned, $total, $cashGiven, $change, $walletAdd, $method === 'wallet' ? 'paid' : 'pending']);
    $orderId = (int)$pdo->lastInsertId();

    $pdo->prepare('INSERT INTO order_status_log (order_id, status) VALUES (?, ?)')->execute([$orderId, 'placed']);

    // ----- wallet -----
    $wallet = null;
    if ($method === 'wallet') $wallet = wallet_move($pdo, $customerId, -$total, 'payment', "Paid order #$orderId", $orderId);
    if ($walletAdd > 0)       $wallet = wallet_move($pdo, $customerId, $walletAdd, 'topup', "Added at the cashier with order #$orderId", $orderId);
    if ($change > 0)          $wallet = wallet_move($pdo, $customerId, $change, 'change', "Change from order #$orderId (gave " . CURRENCY . number_format($cashGiven, 2) . ')', $orderId);

    $addItem = $pdo->prepare('INSERT INTO order_items (order_id, product_id, name, qty, unit_price, on_sale) VALUES (?,?,?,?,?,?)');
    $dec     = $pdo->prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    foreach ($lines as [$p, $qty]) {
        $addItem->execute([$orderId, $p['id'], trim(($p['brand'] ?? '') . ' ' . $p['name']), $qty, $p['final_price'], $p['on_sale'] ? 1 : 0]);
        $dec->execute([$qty, $p['id']]);
        log_stock($pdo, $p['id'], -$qty, 'sale', "Sold to $name", $orderId);
    }

    $upgrade = null;
    {
        if ($ptsUsed > 0) add_points($pdo, $card['id'], -$ptsUsed, 'redeem', "Used on order #$orderId", $orderId);
        if ($ptsEarned > 0) $upgrade = add_points($pdo, $card['id'], $ptsEarned, 'earn', "Order #$orderId", $orderId);
        $pdo->prepare('UPDATE customers SET total_spent = total_spent + ? WHERE id = ?')->execute([$total, $card['id']]);
    }

    $pdo->commit();
    json_out([
        'ok' => true, 'order_id' => $orderId, 'payment' => $method,
        'subtotal' => $subtotal, 'points_used' => $ptsUsed, 'points_discount' => $ptsDiscount,
        'points_earned' => $ptsEarned, 'total' => $total,
        'card' => card_info($pdo, $card['id']),
        'change' => $change, 'wallet_add' => $walletAdd, 'to_pay' => $toPay, 'wallet' => $wallet ?? profile($pdo, $customerId)['wallet'],
        'upgrade' => $upgrade,
    ]);
} catch (RuntimeException $e) {
    $pdo->rollBack();
    json_out(['error' => $e->getMessage()], 409);
}
