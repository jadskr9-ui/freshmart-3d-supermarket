<?php
/*
 * Customer accounts: sign up, login, forgot password (security question),
 * profile, order history + returns, wallet, reviews and problem reports.
 */
require __DIR__ . '/../includes/config.php';
require __DIR__ . '/../includes/loyalty.php';
require __DIR__ . '/../includes/account.php';

$action = $_GET['action'] ?? '';
$in     = json_in();
$pdo    = db();
$s      = fn($k, $max = 255) => mb_substr(trim((string)($in[$k] ?? '')), 0, $max);

/** Checks the sign-up / reset password rules. */
function check_password(string $p, string $p2): void {
    if (mb_strlen($p) < 6)  json_out(['error' => 'The password needs at least 6 characters.', 'field' => 'password'], 422);
    if ($p !== $p2)         json_out(['error' => 'The two passwords are not the same.', 'field' => 'password2'], 422);
}

switch ($action) {

// ---------------------------------------------------------------- who is logged in
case 'status':
    $id = current_customer_id();
    json_out(['logged_in' => (bool)$id, 'user' => $id ? profile($pdo, $id) : null,
              'is_admin' => is_admin(), 'store' => STORE_NAME, 'questions' => SECURITY_QUESTIONS]);

// ---------------------------------------------------------------- sign up
case 'signup':
    $name = $s('name', 100); $phone = $s('phone', 30); $phone2 = $s('phone2', 30); $email = $s('email', 120);
    $area = $s('area', 80); $street = $s('street', 120); $building = $s('building', 80);
    $q = $s('question', 40); $answer = mb_strtolower($s('answer', 100));
    if (mb_strlen($name) < 2)          json_out(['error' => 'Enter your full name.', 'field' => 'name'], 422);
    if (strlen(digits($phone)) < 7)    json_out(['error' => 'Enter a valid phone number.', 'field' => 'phone'], 422);
    if ($phone2 !== '' && strlen(digits($phone2)) < 7) json_out(['error' => 'The other number is not valid.', 'field' => 'phone2'], 422);
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) json_out(['error' => 'The email is not valid.', 'field' => 'email'], 422);
    if ($area === '' || $street === '' || $building === '') json_out(['error' => 'Enter your area, street and building.', 'field' => 'area'], 422);
    check_password((string)($in['password'] ?? ''), (string)($in['password2'] ?? ''));
    if (!isset(SECURITY_QUESTIONS[$q]) || mb_strlen($answer) < 2) json_out(['error' => 'Choose a security question and write the answer.', 'field' => 'answer'], 422);
    $lat = is_numeric($in['lat'] ?? null) ? round((float)$in['lat'], 6) : null;
    $lng = is_numeric($in['lng'] ?? null) ? round((float)$in['lng'], 6) : null;

    $old = find_customer_by_phone($pdo, $phone);
    if ($old && $old['password_hash']) json_out(['error' => 'This number is already in use. Log in?', 'field' => 'phone', 'code' => 'phone_taken'], 409);

    $pdo->beginTransaction();
    $fields = [$name, $phone, $phone2 ?: null, $email ?: null, $area, $street, $building, $lat, $lng,
               password_hash($in['password'], PASSWORD_DEFAULT), $q, password_hash($answer, PASSWORD_DEFAULT)];
    if ($old) {
        // this phone already had a loyalty card from the cashier: it becomes the account (points kept)
        $pdo->prepare('UPDATE customers SET full_name=?, phone=?, phone2=?, email=?, area=?, street=?, building=?, lat=?, lng=?,
                       password_hash=?, security_question=?, security_answer_hash=?, address=? WHERE id=?')
            ->execute([...$fields, "Bldg $building, $street, $area", $old['id']]);
        $id = (int)$old['id'];
    } else {
        $pdo->prepare('INSERT INTO customers (card_number, full_name, phone, phone2, email, area, street, building, lat, lng,
                       password_hash, security_question, security_answer_hash, address) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([new_card_number($pdo), ...$fields, "Bldg $building, $street, $area"]);
        $id = (int)$pdo->lastInsertId();
        add_points($pdo, $id, WELCOME_POINTS, 'welcome', 'Welcome gift');
    }
    $pdo->commit();
    // the account is created, but you log in yourself afterwards
    json_out(['ok' => true, 'claimed' => (bool)$old, 'phone' => $phone]);

// ---------------------------------------------------------------- is this phone number free? (checked while typing)
case 'phone_check':
    $c = strlen(digits($s('phone', 30))) >= 7 ? find_customer_by_phone($pdo, $s('phone', 30)) : null;
    json_out(['taken' => (bool)($c && $c['password_hash'])]);

// ---------------------------------------------------------------- login (name or phone + password)
case 'login':
    $fails = array_filter($_SESSION['login_fails'] ?? [], fn($t) => $t > time() - 300);
    if (count($fails) >= LOGIN_MAX_FAIL) json_out(['error' => 'Too many wrong tries. Wait 5 minutes and try again.'], 429);
    $who = $s('login', 100); $pass = (string)($in['password'] ?? '');
    if ($who === '' || $pass === '') json_out(['error' => 'Enter your name or phone and your password.'], 422);

    $matches = [];
    foreach ($pdo->query('SELECT id, full_name, phone, password_hash FROM customers WHERE password_hash IS NOT NULL')->fetchAll() as $c) {
        $sameName = mb_strtolower(preg_replace('/\s+/', ' ', $c['full_name'])) === mb_strtolower(preg_replace('/\s+/', ' ', $who));
        if ($sameName || same_phone($c['phone'], $who)) $matches[] = $c;
    }
    $ok = array_values(array_filter($matches, fn($c) => password_verify($pass, $c['password_hash'])));
    if (count($ok) !== 1) {
        $fails[] = time(); $_SESSION['login_fails'] = $fails;
        $msg = count($ok) > 1 ? 'More than one account has this name. Log in with your phone number.'
                              : 'Wrong name/phone or password.';
        json_out(['error' => $msg], 401);
    }
    unset($_SESSION['login_fails']);
    session_regenerate_id(true);
    $_SESSION['customer_id'] = (int)$ok[0]['id'];
    json_out(['ok' => true, 'user' => profile($pdo, (int)$ok[0]['id'])]);

case 'logout':
    unset($_SESSION['customer_id']);
    json_out(['ok' => true]);

// ---------------------------------------------------------------- forgot password
case 'forgot_question':
    $c = find_customer_by_phone($pdo, $s('phone', 30));
    if (!$c || !$c['password_hash'] || !$c['security_question']) json_out(['error' => 'No account with this phone number.'], 404);
    json_out(['question' => $c['security_question']]);

case 'forgot_reset':
    $fails = array_filter($_SESSION['reset_fails'] ?? [], fn($t) => $t > time() - 300);
    if (count($fails) >= LOGIN_MAX_FAIL) json_out(['error' => 'Too many wrong answers. Wait 5 minutes and try again.'], 429);
    $c = find_customer_by_phone($pdo, $s('phone', 30));
    if (!$c || !$c['password_hash']) json_out(['error' => 'No account with this phone number.'], 404);
    if (!password_verify(mb_strtolower($s('answer', 100)), (string)$c['security_answer_hash'])) {
        $fails[] = time(); $_SESSION['reset_fails'] = $fails;
        json_out(['error' => 'The answer is not correct.', 'field' => 'answer'], 401);
    }
    check_password((string)($in['password'] ?? ''), (string)($in['password2'] ?? ''));
    $pdo->prepare('UPDATE customers SET password_hash = ? WHERE id = ?')->execute([password_hash($in['password'], PASSWORD_DEFAULT), $c['id']]);
    unset($_SESSION['reset_fails']);
    session_regenerate_id(true);
    $_SESSION['customer_id'] = (int)$c['id'];
    json_out(['ok' => true, 'user' => profile($pdo, (int)$c['id'])]);

// ---------------------------------------------------------------- order history + returns
case 'orders':
    $id = require_customer();
    auto_track($pdo, $id);
    $st = $pdo->prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 50');
    $st->execute([$id]);
    $orders = $st->fetchAll();
    $items = $pdo->prepare('SELECT id, name, qty, returned_qty, unit_price, on_sale FROM order_items WHERE order_id = ?');
    $rev = $pdo->prepare('SELECT rating FROM reviews WHERE order_id = ?');
    $log = $pdo->prepare('SELECT status, MIN(created_at) AS at FROM order_status_log WHERE order_id = ? GROUP BY status');
    foreach ($orders as &$o) {
        $items->execute([$o['id']]);
        $o['items'] = $items->fetchAll();
        $del = delivered_at($pdo, $o);
        $o['return_until'] = $del ? date('Y-m-d H:i:s', $del + RETURN_DAYS * 86400) : null;
        $o['can_return'] = $del && time() < $del + RETURN_DAYS * 86400;
        $rev->execute([$o['id']]);
        $o['reviewed'] = $rev->fetchColumn() !== false;
        $log->execute([$o['id']]);
        $o['tracking'] = $log->fetchAll(PDO::FETCH_KEY_PAIR);      // status => first time
    }
    json_out(['orders' => $orders, 'return_days' => RETURN_DAYS, 'auto_track' => AUTO_TRACK]);

case 'return_items':
    $id = require_customer();
    $orderId = (int)($in['order_id'] ?? 0);
    $pdo->beginTransaction();
    try {
        $st = $pdo->prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ? FOR UPDATE');
        $st->execute([$orderId, $id]);
        $o = $st->fetch();
        if (!$o) throw new RuntimeException('Order not found.');
        if ($o['status'] === 'cancelled') throw new RuntimeException('This order was cancelled.');
        $del = delivered_at($pdo, $o);
        if (!$del) throw new RuntimeException('You can return products after the order is delivered.');
        if (time() > $del + RETURN_DAYS * 86400) throw new RuntimeException('Returns are only possible ' . RETURN_DAYS . ' days after delivery.');
        $share = $o['subtotal'] > 0 ? $o['total'] / $o['subtotal'] : 1;     // points discount is shared over the items
        $refund = 0; $count = 0;
        $get = $pdo->prepare('SELECT * FROM order_items WHERE id = ? AND order_id = ? FOR UPDATE');
        foreach ((array)($in['items'] ?? []) as $it) {
            $qty = (int)($it['qty'] ?? 0);
            if ($qty <= 0) continue;
            $get->execute([(int)($it['id'] ?? 0), $orderId]);
            $line = $get->fetch();
            if (!$line) throw new RuntimeException('Item not found in this order.');
            if ($line['on_sale']) throw new RuntimeException("{$line['name']} was bought on sale, so it can't be returned.");
            if ($qty > $line['qty'] - $line['returned_qty']) throw new RuntimeException("You can return at most " . ($line['qty'] - $line['returned_qty']) . " × {$line['name']}.");
            $pdo->prepare('UPDATE order_items SET returned_qty = returned_qty + ? WHERE id = ?')->execute([$qty, $line['id']]);
            if ($line['product_id']) {
                $pdo->prepare('UPDATE products SET stock = stock + ? WHERE id = ?')->execute([$qty, $line['product_id']]);
                log_stock($pdo, (int)$line['product_id'], $qty, 'return', "Returned from order #$orderId", $orderId);
            }
            $refund += $line['unit_price'] * $qty * $share;
            $count  += $qty;
        }
        if (!$count) throw new RuntimeException('Choose what you want to return.');
        $refund = round($refund, 2);
        $balance = wallet_move($pdo, $id, $refund, 'refund', "Returned $count item" . ($count > 1 ? 's' : '') . " from order #$orderId", $orderId);
        $pdo->commit();
        json_out(['ok' => true, 'refund' => $refund, 'wallet' => $balance]);
    } catch (RuntimeException $e) {
        $pdo->rollBack();
        json_out(['error' => $e->getMessage()], 409);
    }

// ---------------------------------------------------------------- wallet
case 'wallet':
    $id = require_customer();
    $st = $pdo->prepare('SELECT * FROM wallet_transactions WHERE customer_id = ? ORDER BY id DESC LIMIT 100');
    $st->execute([$id]);
    json_out(['balance' => profile($pdo, $id)['wallet'], 'history' => $st->fetchAll()]);

// (no "top up" here: money only goes into the wallet at the cashier – change, "add to my card" – or with a return)

// ---------------------------------------------------------------- reviews (only after buying)
case 'reviews':
    $rows = $pdo->query('SELECT r.rating, r.comment, r.created_at, c.full_name FROM reviews r JOIN customers c ON c.id = r.customer_id
                         ORDER BY r.id DESC LIMIT 30')->fetchAll();
    foreach ($rows as &$r) {                       // only the first name + initial is shown publicly
        $parts = preg_split('/\s+/', trim($r['full_name']));
        $r['name'] = $parts[0] . (isset($parts[1]) ? ' ' . mb_substr($parts[1], 0, 1) . '.' : '');
        unset($r['full_name']);
    }
    $avg = $pdo->query('SELECT AVG(rating) AS a, COUNT(*) AS n FROM reviews')->fetch();
    json_out(['reviews' => $rows, 'average' => $avg['n'] ? round((float)$avg['a'], 1) : null, 'count' => (int)$avg['n']]);

case 'review_add':
    $id = require_customer();
    $orderId = (int)($in['order_id'] ?? 0);
    $rating = (int)($in['rating'] ?? 0);
    $comment = $s('comment', 1000);
    $st = $pdo->prepare("SELECT id FROM orders WHERE id = ? AND customer_id = ? AND status <> 'cancelled'");
    $st->execute([$orderId, $id]);
    if (!$st->fetch()) json_out(['error' => 'You can only review an order you bought.'], 403);
    $st = $pdo->prepare('SELECT COUNT(*) FROM reviews WHERE order_id = ?');
    $st->execute([$orderId]);
    if ($st->fetchColumn()) json_out(['error' => 'You already reviewed this order.'], 409);
    if ($rating < 1 || $rating > 5) json_out(['error' => 'Choose 1 to 5 stars.', 'field' => 'rating'], 422);
    if (mb_strlen($comment) < 3) json_out(['error' => 'Write a few words.', 'field' => 'comment'], 422);
    $pdo->prepare('INSERT INTO reviews (customer_id, order_id, rating, comment) VALUES (?,?,?,?)')->execute([$id, $orderId, $rating, $comment]);
    json_out(['ok' => true]);

// ---------------------------------------------------------------- report a problem (anyone)
case 'report':
    $msg = $s('message', 2000);
    if (mb_strlen($msg) < 5) json_out(['error' => 'Describe the problem in a few words.', 'field' => 'message'], 422);
    $id = current_customer_id() ?: null;
    $name = $s('name', 100); $contact = $s('contact', 120);
    if ($id) { $p = profile($pdo, $id); $name = $name ?: $p['full_name']; $contact = $contact ?: $p['phone']; }
    $pdo->prepare('INSERT INTO reports (customer_id, name, contact, topic, message) VALUES (?,?,?,?,?)')
        ->execute([$id, $name ?: null, $contact ?: null, $s('topic', 40) ?: 'other', $msg]);
    json_out(['ok' => true]);

default:
    json_out(['error' => 'Unknown action'], 400);
}
