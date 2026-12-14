<?php
// Customer accounts + wallet helpers (used by api/account.php, api/order.php and api/admin.php)

const RETURN_DAYS    = 4;       // products can be returned this many days after delivery (sale products never)
const TOPUP_MAX      = 500;     // most $ you can ask the cashier to put on your card at once
const LOGIN_MAX_FAIL = 5;       // wrong passwords allowed per 5 minutes (per browser)
const SECURITY_QUESTIONS = [
    'first_school' => 'What was the name of your first school?',
    'pet'          => 'What was the name of your first pet?',
    'city_born'    => 'In which city were you born?',
    'best_friend'  => 'What is the name of your childhood best friend?',
    'mother_name'  => "What is your mother's first name?",
];

// AUTOMATIC ORDER TRACKING: minutes after the order when each step happens by itself
const AUTO_TRACK = ['packed' => 2, 'on_the_way' => 5, 'delivered' => 15];

/** Moves open orders forward in time (placed -> packed -> on the way -> delivered) and writes each step's time. */
function auto_track(PDO $pdo, ?int $customerId = null): void {
    $rank = ['pending' => 0, 'paid' => 0, 'packed' => 1, 'on_the_way' => 2, 'delivered' => 3];
    $sql = "SELECT id, status, created_at, TIMESTAMPDIFF(SECOND, created_at, NOW()) AS age FROM orders
            WHERE status IN ('pending','paid','packed','on_the_way')" . ($customerId ? ' AND customer_id = ?' : '');
    $st = $pdo->prepare($sql);
    $st->execute($customerId ? [$customerId] : []);
    $log = $pdo->prepare('INSERT INTO order_status_log (order_id, status, created_at) VALUES (?, ?, ? + INTERVAL ? MINUTE)');
    $has = $pdo->prepare('SELECT COUNT(*) FROM order_status_log WHERE order_id = ? AND status = ?');
    foreach ($st->fetchAll() as $o) {
        $target = null;
        foreach (AUTO_TRACK as $step => $min) if ($o['age'] >= $min * 60) $target = $step;
        if (!$target || $rank[$target] <= $rank[$o['status']]) continue;
        foreach (AUTO_TRACK as $step => $min) {
            if ($rank[$step] <= $rank[$o['status']] || $rank[$step] > $rank[$target]) continue;
            $has->execute([$o['id'], $step]);
            if (!$has->fetchColumn()) $log->execute([$o['id'], $step, $o['created_at'], $min]);
        }
        $pdo->prepare('UPDATE orders SET status = ? WHERE id = ?')->execute([$target, $o['id']]);
    }
}

/** When the order was delivered (unix time), or null if it is not delivered yet. */
function delivered_at(PDO $pdo, array $o): ?int {
    if ($o['status'] !== 'delivered') return null;
    $st = $pdo->prepare("SELECT MIN(created_at) FROM order_status_log WHERE order_id = ? AND status = 'delivered'");
    $st->execute([$o['id']]);
    $at = $st->fetchColumn();
    return $at ? strtotime($at) : strtotime($o['created_at']) + AUTO_TRACK['delivered'] * 60;
}

function digits(string $s): string { return preg_replace('/\D/', '', $s); }

/** Same phone? (also accepts it with or without the 961 country code) */
function same_phone(string $a, string $b): bool {
    $a = digits($a); $b = digits($b);
    return strlen($a) >= 6 && strlen($b) >= 6 && substr($a, -8) === substr($b, -8);
}

function find_customer_by_phone(PDO $pdo, string $phone): ?array {
    foreach ($pdo->query('SELECT * FROM customers')->fetchAll() as $c) {
        if (same_phone($c['phone'], $phone)) return $c;
    }
    return null;
}

function current_customer_id(): int { return (int)($_SESSION['customer_id'] ?? 0); }

function require_customer(): int {
    $id = current_customer_id();
    if (!$id) json_out(['error' => 'Please log in first.', 'login' => true], 401);
    return $id;
}

/** What the browser gets about the logged-in customer (never the password). */
function profile(PDO $pdo, int $id): ?array {
    $card = card_info($pdo, $id);
    if (!$card) return null;
    $st = $pdo->prepare('SELECT phone2, email, area, street, building, lat, lng, wallet_balance, security_question FROM customers WHERE id = ?');
    $st->execute([$id]);
    $c = $st->fetch();
    $orders = $pdo->prepare("SELECT COUNT(*) FROM orders WHERE customer_id = ? AND status <> 'cancelled'");
    $orders->execute([$id]);
    return $card + [
        'phone2'   => $c['phone2'], 'email' => $c['email'],
        'area'     => $c['area'], 'street' => $c['street'], 'building' => $c['building'],
        'lat'      => $c['lat'] !== null ? (float)$c['lat'] : null, 'lng' => $c['lng'] !== null ? (float)$c['lng'] : null,
        'wallet'   => (float)$c['wallet_balance'],
        'orders'   => (int)$orders->fetchColumn(),
    ];
}

/** Full delivery address in one line. */
function address_line(array $c): string {
    return implode(', ', array_filter([
        $c['building'] ? 'Bldg ' . $c['building'] : null, $c['street'] ?? null, $c['area'] ?? null,
    ])) ?: ($c['address'] ?? '');
}

/** Adds (+) or takes (-) money from the wallet and writes the history line. */
function wallet_move(PDO $pdo, int $customerId, float $amount, string $type, string $note, ?int $orderId = null): float {
    $amount = round($amount, 2);
    $pdo->prepare('UPDATE customers SET wallet_balance = wallet_balance + ? WHERE id = ?')->execute([$amount, $customerId]);
    $st = $pdo->prepare('SELECT wallet_balance FROM customers WHERE id = ?');
    $st->execute([$customerId]);
    $after = (float)$st->fetchColumn();
    if ($after < -0.001) throw new RuntimeException('Not enough money in your wallet.');
    $pdo->prepare('INSERT INTO wallet_transactions (customer_id, type, amount, balance_after, note, order_id) VALUES (?,?,?,?,?,?)')
        ->execute([$customerId, $type, $amount, $after, $note, $orderId]);
    return $after;
}
