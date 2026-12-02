<?php
// POST api/order.php  -> place an order at the cashier
require __DIR__ . '/../includes/config.php';
require __DIR__ . '/../includes/loyalty.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_out(['error' => 'POST only'], 405);
if (is_admin()) json_out(['error' => 'Staff are logged in as admin and cannot buy. Log out first.'], 403);

$in      = json_in();
$name    = trim($in['name'] ?? '');
$phone   = trim($in['phone'] ?? '');
$address = trim($in['address'] ?? '');
$method  = $in['payment'] ?? '';
$items   = $in['items'] ?? [];
$cardNo  = trim($in['card_number'] ?? '');
$usePts  = !empty($in['use_points']);

if ($name === '' || $phone === '' || $address === '') json_out(['error' => 'Please fill name, phone and address.'], 422);
if (!in_array($method, ['cod', 'whish'], true))       json_out(['error' => 'Choose a payment method.'], 422);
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

    // ----- loyalty card -----
    $card = null; $ptsUsed = 0; $ptsDiscount = 0.0; $ptsEarned = 0;
    if ($cardNo !== '') {
        $card = find_card($pdo, $cardNo);
        if (!$card) throw new RuntimeException('Loyalty card not found.');
        if ($usePts) {
            // spend whole dollars only, never more than the bill
            $maxDollars  = min(intdiv($card['points'], POINTS_PER_DOLLAR_OFF), (int)floor($subtotal));
            $ptsUsed     = $maxDollars * POINTS_PER_DOLLAR_OFF;
            $ptsDiscount = (float)$maxDollars;
        }
    }
    $total = round($subtotal - $ptsDiscount, 2);
    if ($card) $ptsEarned = (int)floor($total * POINTS_PER_DOLLAR * $card['multiplier']);

    $pdo->prepare('INSERT INTO orders (customer_id, customer_name, phone, address, payment_method, whish_phone, whish_ref,
                                       subtotal, points_used, points_discount, points_earned, total)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$card['id'] ?? null, $name, $phone, $address, $method, $whishPhone, $whishRef,
                   $subtotal, $ptsUsed, $ptsDiscount, $ptsEarned, $total]);
    $orderId = (int)$pdo->lastInsertId();

    $addItem = $pdo->prepare('INSERT INTO order_items (order_id, product_id, name, qty, unit_price, on_sale) VALUES (?,?,?,?,?,?)');
    $dec     = $pdo->prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    foreach ($lines as [$p, $qty]) {
        $addItem->execute([$orderId, $p['id'], trim(($p['brand'] ?? '') . ' ' . $p['name']), $qty, $p['final_price'], $p['on_sale'] ? 1 : 0]);
        $dec->execute([$qty, $p['id']]);
        log_stock($pdo, $p['id'], -$qty, 'sale', "Sold to $name", $orderId);
    }

    $upgrade = null;
    if ($card) {
        if ($ptsUsed > 0) add_points($pdo, $card['id'], -$ptsUsed, 'redeem', "Used on order #$orderId", $orderId);
        if ($ptsEarned > 0) $upgrade = add_points($pdo, $card['id'], $ptsEarned, 'earn', "Order #$orderId", $orderId);
        $pdo->prepare('UPDATE customers SET total_spent = total_spent + ? WHERE id = ?')->execute([$total, $card['id']]);
    }

    $pdo->commit();
    json_out([
        'ok' => true, 'order_id' => $orderId, 'payment' => $method,
        'subtotal' => $subtotal, 'points_used' => $ptsUsed, 'points_discount' => $ptsDiscount,
        'points_earned' => $ptsEarned, 'total' => $total,
        'card' => $card ? card_info($pdo, $card['id']) : null,
        'upgrade' => $upgrade,
    ]);
} catch (RuntimeException $e) {
    $pdo->rollBack();
    json_out(['error' => $e->getMessage()], 409);
}
