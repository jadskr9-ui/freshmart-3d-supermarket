<?php
// Admin API - every action needs a Face ID (or PIN) login.
require __DIR__ . '/../includes/config.php';
require __DIR__ . '/../includes/loyalty.php';
require_admin();

$action = $_GET['action'] ?? '';
$pdo    = db();
$in     = json_in();

/** Makes sure a section exists; a brand-new one is put on the first empty shelf. */
function ensure_section(PDO $pdo, string $name, ?string $color = null): int {
    $st = $pdo->prepare('SELECT id FROM sections WHERE name = ?');
    $st->execute([$name]);
    $id = (int)$st->fetchColumn();
    if (!$id) {
        $pdo->prepare('INSERT INTO sections (name, sign_color) VALUES (?, ?)')->execute([$name, $color ?: '#0f766e']);
        $id = (int)$pdo->lastInsertId();
    }
    $map = shelf_map($pdo);
    if (!in_array($id, $map, true)) {                    // not on a shelf yet: first free one (free spot last)
        $free = array_values(array_filter(array_keys(SHELF_SLOTS), fn($k) => !isset($map[$k])));
        usort($free, fn($a, $b) => (str_starts_with($a, 'A5') <=> str_starts_with($b, 'A5')) ?: strcmp($a, $b));
        if ($free) set_shelf($pdo, $free[0], $id);
    }
    return $id;
}

switch ($action) {

case 'info':   // who is logged in + rules shown in the panel
    json_out([
        'name'                  => $_SESSION['admin_name'] ?? 'admin',
        'sale_rules'            => SALE_RULES,
        'points_per_dollar'     => POINTS_PER_DOLLAR,
        'points_per_dollar_off' => POINTS_PER_DOLLAR_OFF,
        'welcome_points'        => WELCOME_POINTS,
    ]);

case 'stats':
    $rows = array_map('decorate_product', $pdo->query('SELECT * FROM products')->fetchAll());
    json_out([
        'products'     => count($rows),
        'on_sale'      => count(array_filter($rows, fn($p) => $p['on_sale'])),
        'expired'      => count(array_filter($rows, fn($p) => $p['expired'])),
        'low_stock'    => count(array_filter($rows, fn($p) => $p['stock'] < 10)),
        'orders'       => (int)$pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn(),
        'pending'      => (int)$pdo->query("SELECT COUNT(*) FROM orders WHERE status='pending'")->fetchColumn(),
        'revenue'      => (float)$pdo->query("SELECT COALESCE(SUM(total),0) FROM orders WHERE status IN ('paid','delivered')")->fetchColumn(),
        'today_orders' => (int)$pdo->query('SELECT COUNT(*) FROM orders WHERE DATE(created_at)=CURDATE()')->fetchColumn(),
        'members'      => (int)$pdo->query('SELECT COUNT(*) FROM customers')->fetchColumn(),
        'points_out'   => (int)$pdo->query('SELECT COALESCE(SUM(points),0) FROM customers')->fetchColumn(),
        'tiers'        => $pdo->query('SELECT t.name, t.color, COUNT(c.id) AS members FROM loyalty_tiers t
                                       LEFT JOIN customers c ON c.tier_id = t.id GROUP BY t.id ORDER BY t.min_lifetime_pts')->fetchAll(),
        'top_products' => $pdo->query('SELECT name, SUM(qty) AS sold FROM order_items GROUP BY name ORDER BY sold DESC LIMIT 5')->fetchAll(),
    ]);

case 'customers':
    // never send password / security answer hashes to the browser
    json_out($pdo->query('SELECT c.id, c.card_number, c.full_name, c.phone, c.phone2, c.email, c.address, c.area, c.street, c.building,
                                 c.points, c.lifetime_points, c.total_spent, c.tier_id, c.created_at, c.wallet_balance,
                                 (c.password_hash IS NOT NULL) AS has_account, t.name AS tier, t.color AS tier_color,
                                 (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS orders
                          FROM customers c JOIN loyalty_tiers t ON t.id = c.tier_id
                          ORDER BY c.lifetime_points DESC')->fetchAll());

case 'customer_history':
    $st = $pdo->prepare('SELECT type, points, note, order_id, created_at FROM points_transactions WHERE customer_id=? ORDER BY created_at DESC, id DESC');
    $st->execute([(int)($_GET['id'] ?? 0)]);
    json_out($st->fetchAll());

case 'bonus_points':
    $pts = (int)($in['points'] ?? 0);
    if ($pts === 0) json_out(['error' => 'Enter a number of points'], 422);
    $up = add_points($pdo, (int)($in['id'] ?? 0), $pts, 'bonus', trim($in['note'] ?? '') ?: 'Bonus from admin');
    json_out(['ok' => true, 'upgrade' => $up]);

// ---------- card levels (auto upgrade rules) ----------
case 'tiers':
    json_out([
        'tiers'    => $pdo->query('SELECT t.*, (SELECT COUNT(*) FROM customers c WHERE c.tier_id = t.id) AS members
                                   FROM loyalty_tiers t ORDER BY min_lifetime_pts')->fetchAll(),
        'upgrades' => upgrade_history($pdo),
    ]);

case 'save_tiers':
    $rows = $in['tiers'] ?? [];
    $st = $pdo->prepare('UPDATE loyalty_tiers SET min_lifetime_pts=?, multiplier=?, upgrade_bonus=?, color=? WHERE id=?');
    foreach ($rows as $t) {
        $min = max(0, (int)$t['min_lifetime_pts']);
        if ((int)$t['id'] === 1) $min = 0;              // first level always starts at 0
        $mul = max(1, min(9.99, (float)$t['multiplier']));
        $col = preg_match('/^#[0-9a-fA-F]{6}$/', $t['color'] ?? '') ? $t['color'] : '#94a3b8';
        $st->execute([$min, $mul, max(0, (int)$t['upgrade_bonus']), $col, (int)$t['id']]);
    }
    // cards that already reached a level get it now (with the gift)
    foreach ($pdo->query('SELECT id FROM customers')->fetchAll(PDO::FETCH_COLUMN) as $cid) update_tier($pdo, (int)$cid);
    json_out(['ok' => true]);

// ---------- store layout (Edit store) ----------
case 'layout':
    $slots = shelf_map($pdo);
    $out = [];
    foreach (SHELF_SLOTS as $key => $label) $out[] = ['slot' => $key, 'label' => $label, 'section_id' => $slots[$key] ?? null];
    json_out([
        'slots'    => $out,
        'sections' => $pdo->query('SELECT s.*, (SELECT COUNT(*) FROM products p WHERE p.category = s.name) AS products,
                                          IF(s.shelves = \'\', 0, LENGTH(s.shelves) - LENGTH(REPLACE(s.shelves, \',\', \'\')) + 1) AS shelves
                                   FROM sections s ORDER BY s.name')->fetchAll(),
    ]);

case 'assign_slot':
    $slot = $in['slot'] ?? '';
    if (!isset(SHELF_SLOTS[$slot])) json_out(['error' => 'Unknown shelf'], 422);
    $sec = $in['section_id'] ? (int)$in['section_id'] : null;
    set_shelf($pdo, $slot, $sec);
    json_out(['ok' => true]);

case 'save_section':
    $name  = trim($in['name'] ?? '');
    $color = preg_match('/^#[0-9a-fA-F]{6}$/', $in['sign_color'] ?? '') ? $in['sign_color'] : '#0f766e';
    if ($name === '' || mb_strlen($name) > 50) json_out(['error' => 'Give the section a name (max 50 letters).'], 422);
    if (!empty($in['id'])) {
        $old = $pdo->prepare('SELECT name FROM sections WHERE id=?');
        $old->execute([(int)$in['id']]);
        $oldName = $old->fetchColumn();
        try {
            $pdo->prepare('UPDATE sections SET name=?, sign_color=? WHERE id=?')->execute([$name, $color, (int)$in['id']]);
        } catch (PDOException $e) { json_out(['error' => 'A section with that name already exists.'], 409); }
        $pdo->prepare('UPDATE products SET category=? WHERE category=?')->execute([$name, $oldName]);   // rename keeps its products
    } else {
        $chk = $pdo->prepare('SELECT COUNT(*) FROM sections WHERE name=?');
        $chk->execute([$name]);
        if ($chk->fetchColumn()) json_out(['error' => 'A section with that name already exists.'], 409);
        ensure_section($pdo, $name, $color);
    }
    json_out(['ok' => true]);

case 'delete_section':
    $id = (int)($in['id'] ?? 0);
    $st = $pdo->prepare('SELECT COUNT(*) FROM products p JOIN sections s ON s.name = p.category WHERE s.id=?');
    $st->execute([$id]);
    if ($st->fetchColumn() > 0) json_out(['error' => 'Move its products to another section first.'], 409);
    $pdo->prepare('DELETE FROM sections WHERE id=?')->execute([$id]);
    json_out(['ok' => true]);

case 'move_product':
    $st = $pdo->prepare('SELECT name FROM sections WHERE id=?');
    $st->execute([(int)($in['section_id'] ?? 0)]);
    $sec = $st->fetchColumn();
    if (!$sec) json_out(['error' => 'Unknown section'], 422);
    $pdo->prepare('UPDATE products SET category=? WHERE id=?')->execute([$sec, (int)($in['id'] ?? 0)]);
    json_out(['ok' => true]);

case 'delete_customer':
    $pdo->prepare('DELETE FROM customers WHERE id=?')->execute([(int)($in['id'] ?? 0)]);
    json_out(['ok' => true]);

case 'products':
    $rows = $pdo->query('SELECT * FROM products ORDER BY category, name')->fetchAll();
    json_out(array_map('decorate_product', $rows));

case 'save_product':
    $name  = trim($in['name'] ?? '');
    $cat   = trim($in['category'] ?? '');
    $price = (float)($in['price'] ?? 0);
    $stock = (int)($in['stock'] ?? 0);
    $exp   = ($in['expiry_date'] ?? '') ?: null;
    $color = preg_match('/^#[0-9a-fA-F]{6}$/', $in['color'] ?? '') ? $in['color'] : '#3b82f6';
    $shape = in_array($in['shape'] ?? '', ['box','bottle','can','bag'], true) ? $in['shape'] : 'box';
    $brand = mb_substr(trim($in['brand'] ?? ''), 0, 50);
    $image = trim($in['image'] ?? '');                        // small JPEG/PNG photo as a data URL, or '' for none
    if ($image !== '' && (!preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$#', $image) || strlen($image) > 400000))
        json_out(['error' => 'The photo must be a JPG/PNG image (it is made smaller automatically).'], 422);
    $image = $image === '' ? null : $image;
    if ($name === '' || $cat === '' || $price <= 0) json_out(['error' => 'Name, category and a price above 0 are required.'], 422);

    if ($stock < 0) json_out(['error' => 'Stock cannot be negative.'], 422);
    ensure_section($pdo, $cat);
    if (!empty($in['id'])) {
        $id  = (int)$in['id'];
        $old = $pdo->prepare('SELECT stock FROM products WHERE id=?');
        $old->execute([$id]);
        $diff = $stock - (int)$old->fetchColumn();
        $pdo->prepare('UPDATE products SET name=?, brand=?, category=?, price=?, stock=?, expiry_date=?, color=?, shape=?, image=? WHERE id=?')
            ->execute([$name, $brand, $cat, $price, $stock, $exp, $color, $shape, $image, $id]);
        if ($diff !== 0) log_stock($pdo, $id, $diff, 'adjust', 'Changed in product form');
    } else {
        $pdo->prepare('INSERT INTO products (name, brand, category, price, stock, expiry_date, color, shape, image) VALUES (?,?,?,?,?,?,?,?,?)')
            ->execute([$name, $brand, $cat, $price, $stock, $exp, $color, $shape, $image]);
        log_stock($pdo, (int)$pdo->lastInsertId(), $stock, 'new', 'New product');
    }
    json_out(['ok' => true]);

case 'restock':
    $id  = (int)($in['id'] ?? 0);
    $qty = (int)($in['qty'] ?? 0);
    if ($qty === 0) json_out(['error' => 'Enter how many to add (or a minus number to remove).'], 422);
    $st = $pdo->prepare('SELECT stock FROM products WHERE id=?');
    $st->execute([$id]);
    $cur = $st->fetchColumn();
    if ($cur === false) json_out(['error' => 'Product not found'], 404);
    if ((int)$cur + $qty < 0) json_out(['error' => "Only $cur in stock, cannot remove " . (-$qty) . '.'], 422);
    $pdo->prepare('UPDATE products SET stock = stock + ? WHERE id=?')->execute([$qty, $id]);
    log_stock($pdo, $id, $qty, $qty > 0 ? 'restock' : 'adjust', trim($in['note'] ?? '') ?: ($qty > 0 ? 'Delivery received' : 'Removed (damaged / lost)'));
    json_out(['ok' => true]);

case 'stock_history':
    $id = (int)($_GET['id'] ?? 0);
    $sql = 'SELECT m.*, p.name, a.username FROM stock_movements m JOIN products p ON p.id = m.product_id
            LEFT JOIN admins a ON a.id = m.admin_id' . ($id ? ' WHERE m.product_id = ?' : '') . ' ORDER BY m.id DESC LIMIT 100';
    $st = $pdo->prepare($sql);
    $st->execute($id ? [$id] : []);
    json_out($st->fetchAll());

case 'delete_product':
    $pdo->prepare('DELETE FROM products WHERE id=?')->execute([(int)($in['id'] ?? 0)]);
    json_out(['ok' => true]);

case 'orders':
    require_once __DIR__ . '/../includes/account.php';
    auto_track($pdo);                  // the tracking moves by itself – staff can still change a status by hand
    $orders = $pdo->query('SELECT o.*, c.card_number FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
                           ORDER BY o.created_at DESC LIMIT 200')->fetchAll();
    $items  = $pdo->prepare('SELECT name, qty, returned_qty, unit_price, on_sale FROM order_items WHERE order_id=?');
    foreach ($orders as &$o) {
        $items->execute([$o['id']]);
        $o['items'] = $items->fetchAll();
    }
    json_out($orders);

case 'order_status':
    $status = $in['status'] ?? '';
    if (!in_array($status, ['pending','paid','packed','on_the_way','delivered','cancelled'], true)) json_out(['error' => 'Bad status'], 422);
    $st = $pdo->prepare('SELECT * FROM orders WHERE id=?');
    $st->execute([(int)($in['id'] ?? 0)]);
    $o = $st->fetch();
    if (!$o) json_out(['error' => 'Order not found'], 404);
    $pdo->beginTransaction();
    $pdo->prepare('UPDATE orders SET status=? WHERE id=?')->execute([$status, $o['id']]);
    if ($status !== $o['status']) $pdo->prepare('INSERT INTO order_status_log (order_id, status) VALUES (?, ?)')->execute([$o['id'], $status]);
    // cash on delivery: the driver says how much cash the customer gave -> the change goes to the J&A wallet
    $cash = isset($in['cash_received']) && $in['cash_received'] !== '' ? round((float)$in['cash_received'], 2) : null;
    if ($status === 'delivered' && $o['payment_method'] === 'cod' && $cash !== null && $o['cash_given'] === null && $o['customer_id']) {
        $due = round($o['total'] + $o['wallet_topup'], 2);
        if ($cash < $due) { $pdo->rollBack(); json_out(['error' => 'The cash must be at least ' . CURRENCY . number_format($due, 2) . '.'], 422); }
        if ($cash > $due + 500) { $pdo->rollBack(); json_out(['error' => 'That is too much cash for this order.'], 422); }
        $change = round($cash - $due, 2);
        $pdo->prepare('UPDATE orders SET cash_given=?, change_to_wallet=? WHERE id=?')->execute([$cash, $change, $o['id']]);
        if ($change > 0) {
            require_once __DIR__ . '/../includes/account.php';
            wallet_move($pdo, (int)$o['customer_id'], $change, 'change', "Change from order #{$o['id']} (gave " . CURRENCY . number_format($cash, 2) . ')', (int)$o['id']);
        }
    }
    // cancelling an order paid with the wallet gives the money back to the wallet
    if ($status === 'cancelled' && $o['status'] !== 'cancelled' && $o['payment_method'] === 'wallet' && $o['customer_id']) {
        require_once __DIR__ . '/../includes/account.php';
        wallet_move($pdo, (int)$o['customer_id'], (float)$o['total'], 'refund', "Order #{$o['id']} cancelled", (int)$o['id']);
    }
    $pdo->commit();
    json_out(['ok' => true]);

case 'messages':     // problem reports + customer reviews
    json_out([
        'reports' => $pdo->query('SELECT r.*, c.card_number FROM reports r LEFT JOIN customers c ON c.id = r.customer_id ORDER BY r.id DESC LIMIT 200')->fetchAll(),
        'reviews' => $pdo->query('SELECT r.*, c.full_name, c.card_number FROM reviews r JOIN customers c ON c.id = r.customer_id ORDER BY r.id DESC LIMIT 200')->fetchAll(),
    ]);

case 'report_done':
    $pdo->prepare("UPDATE reports SET status = IF(status='new','done','new') WHERE id=?")->execute([(int)($in['id'] ?? 0)]);
    json_out(['ok' => true]);

case 'delete_review':
    $pdo->prepare('DELETE FROM reviews WHERE id=?')->execute([(int)($in['id'] ?? 0)]);
    json_out(['ok' => true]);

case 'faces':
    $st = $pdo->prepare('SELECT id, label, created_at, last_used FROM admin_faces WHERE admin_id=?');
    $st->execute([$_SESSION['admin_id']]);
    json_out($st->fetchAll());

case 'delete_face':
    $pdo->prepare('DELETE FROM admin_faces WHERE id=? AND admin_id=?')
        ->execute([(int)($in['id'] ?? 0), $_SESSION['admin_id']]);
    json_out(['ok' => true]);

case 'change_pin':
    $pin = (string)($in['pin'] ?? '');
    if (!preg_match('/^\d{4,12}$/', $pin)) json_out(['error' => 'The PIN must be 4 to 12 digits.'], 422);
    $pdo->prepare('UPDATE admins SET pin_hash=? WHERE id=?')
        ->execute([password_hash($pin, PASSWORD_DEFAULT), $_SESSION['admin_id']]);
    json_out(['ok' => true]);

case 'logins':
    json_out($pdo->query('SELECT l.method, l.success, l.ip, l.created_at, a.username FROM admin_logins l
                          LEFT JOIN admins a ON a.id = l.admin_id ORDER BY l.id DESC LIMIT 30')->fetchAll());

default:
    json_out(['error' => 'Unknown action'], 400);
}
