<?php
// Loyalty card at the cashier: look up a card or make a new one.
require __DIR__ . '/../includes/config.php';
require __DIR__ . '/../includes/loyalty.php';

$action = $_GET['action'] ?? '';
$in     = json_in();
$pdo    = db();

switch ($action) {

case 'lookup':
    $card = find_card($pdo, $in['query'] ?? '');
    if (!$card) json_out(['error' => 'No card found with that number or phone.'], 404);
    json_out($card);

case 'auto':
    // The cashier finds the card by itself when name AND phone match the same card.
    $name  = trim($in['name'] ?? '');
    $phone = preg_replace('/\D/', '', $in['phone'] ?? '');
    if (mb_strlen($name) < 2 || strlen($phone) < 6) json_out(['found' => false]);
    $st = $pdo->prepare("SELECT id, full_name, phone FROM customers");
    $st->execute();
    foreach ($st->fetchAll() as $c) {
        $p = preg_replace('/\D/', '', $c['phone']);
        // same number (also accepts it without the 961 country code)
        $samePhone = $p === $phone || substr($p, -8) === substr($phone, -8);
        $sameName  = mb_strtolower(preg_replace('/\s+/', ' ', trim($c['full_name']))) === mb_strtolower(preg_replace('/\s+/', ' ', $name));
        if ($samePhone && $sameName) json_out(['found' => true, 'card' => card_info($pdo, (int)$c['id'])]);
    }
    json_out(['found' => false]);

case 'create':
    $name  = trim($in['name'] ?? '');
    $phone = trim($in['phone'] ?? '');
    if ($name === '' || $phone === '') json_out(['error' => 'Name and phone are needed for a card.'], 422);
    if (find_card($pdo, $phone)) json_out(['error' => 'This phone already has a card. Search for it instead.'], 409);

    $pdo->beginTransaction();
    $pdo->prepare('INSERT INTO customers (card_number, full_name, phone, address) VALUES (?,?,?,?)')
        ->execute([new_card_number($pdo), $name, $phone, trim($in['address'] ?? '') ?: null]);
    $id = (int)$pdo->lastInsertId();
    add_points($pdo, $id, WELCOME_POINTS, 'welcome', 'Welcome gift');
    $pdo->commit();
    json_out(card_info($pdo, $id));

case 'rules':
    json_out([
        'points_per_dollar'     => POINTS_PER_DOLLAR,
        'points_per_dollar_off' => POINTS_PER_DOLLAR_OFF,
        'welcome_points'        => WELCOME_POINTS,
        'tiers'                 => $pdo->query('SELECT name, min_lifetime_pts, multiplier, color FROM loyalty_tiers ORDER BY min_lifetime_pts')->fetchAll(),
    ]);

default:
    json_out(['error' => 'Unknown action'], 400);
}
