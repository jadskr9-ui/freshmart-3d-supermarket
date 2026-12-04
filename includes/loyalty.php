<?php
// Loyalty card helpers (used by api/loyalty.php, api/order.php and api/admin.php)

/** Card with its tier and the next tier, ready to send to the browser. */
function card_info(PDO $pdo, int $customerId): ?array {
    $st = $pdo->prepare('SELECT c.*, t.name AS tier, t.multiplier, t.color AS tier_color
                         FROM customers c JOIN loyalty_tiers t ON t.id = c.tier_id WHERE c.id = ?');
    $st->execute([$customerId]);
    $c = $st->fetch();
    if (!$c) return null;

    $next = $pdo->prepare('SELECT name, min_lifetime_pts FROM loyalty_tiers WHERE min_lifetime_pts > ? ORDER BY min_lifetime_pts LIMIT 1');
    $next->execute([$c['lifetime_points']]);
    $n = $next->fetch();

    return [
        'id'              => (int)$c['id'],
        'card_number'     => $c['card_number'],
        'full_name'       => $c['full_name'],
        'phone'           => $c['phone'],
        'address'         => $c['address'],
        'points'          => (int)$c['points'],
        'lifetime_points' => (int)$c['lifetime_points'],
        'total_spent'     => (float)$c['total_spent'],
        'tier'            => $c['tier'],
        'tier_color'      => $c['tier_color'],
        'multiplier'      => (float)$c['multiplier'],
        'points_value'    => floor($c['points'] / POINTS_PER_DOLLAR_OFF),   // $ the points are worth now
        'next_tier'       => $n ? $n['name'] : null,
        'next_tier_in'    => $n ? (int)$n['min_lifetime_pts'] - (int)$c['lifetime_points'] : 0,
        'created_at'      => $c['created_at'],
    ];
}

/** Find a card by card number or phone number. */
function find_card(PDO $pdo, string $q): ?array {
    $q = trim($q);
    if ($q === '') return null;
    $st = $pdo->prepare('SELECT id FROM customers WHERE card_number = ? OR REPLACE(phone, \' \', \'\') = REPLACE(?, \' \', \'\')');
    $st->execute([strtoupper($q), $q]);
    $id = $st->fetchColumn();
    return $id ? card_info($pdo, (int)$id) : null;
}

function new_card_number(PDO $pdo): string {
    do {
        $num = sprintf('JA-%04d-%04d', random_int(1000, 9999), random_int(0, 9999));
        $st = $pdo->prepare('SELECT COUNT(*) FROM customers WHERE card_number = ?');
        $st->execute([$num]);
    } while ($st->fetchColumn() > 0);
    return $num;
}

/** Adds (or removes) points, writes the history row and moves the card to the right tier. */
function add_points(PDO $pdo, int $customerId, int $points, string $type, string $note, ?int $orderId = null): ?array {
    $pdo->prepare('INSERT INTO points_transactions (customer_id, order_id, type, points, note) VALUES (?,?,?,?,?)')
        ->execute([$customerId, $orderId, $type, $points, $note]);
    $earned = in_array($type, ['earn', 'bonus', 'welcome'], true) && $points > 0 ? $points : 0;
    $pdo->prepare('UPDATE customers SET points = GREATEST(0, points + ?), lifetime_points = lifetime_points + ? WHERE id = ?')
        ->execute([$points, $earned, $customerId]);
    return update_tier($pdo, $customerId, $orderId);
}

/**
 * AUTO UPGRADE: moves the card to the highest level its lifetime points reach.
 * When it goes UP, the upgrade is saved and the gift points of the new level are added.
 * Returns ['from' => 'Silver', 'to' => 'Gold', 'bonus' => 100, 'color' => '#...'] or null.
 */
function update_tier(PDO $pdo, int $customerId, ?int $orderId = null): ?array {
    $st = $pdo->prepare('SELECT c.tier_id, c.lifetime_points, t.min_lifetime_pts, t.name FROM customers c
                         JOIN loyalty_tiers t ON t.id = c.tier_id WHERE c.id = ?');
    $st->execute([$customerId]);
    $cur = $st->fetch();
    if (!$cur) return null;

    $st = $pdo->prepare('SELECT * FROM loyalty_tiers WHERE min_lifetime_pts <= ? ORDER BY min_lifetime_pts DESC LIMIT 1');
    $st->execute([$cur['lifetime_points']]);
    $new = $st->fetch();
    if (!$new || (int)$new['id'] === (int)$cur['tier_id']) return null;

    $pdo->prepare('UPDATE customers SET tier_id = ? WHERE id = ?')->execute([$new['id'], $customerId]);
    if ((int)$new['min_lifetime_pts'] < (int)$cur['min_lifetime_pts']) return null;   // moved down (admin changed rules)

    // the upgrade is saved in the points history (with the gift points, even 0)
    $bonus = (int)$new['upgrade_bonus'];
    $pdo->prepare('INSERT INTO points_transactions (customer_id, order_id, type, points, note) VALUES (?,?,?,?,?)')
        ->execute([$customerId, $orderId, 'upgrade', $bonus, "Upgraded {$cur['name']} → {$new['name']}"]);
    if ($bonus > 0) $pdo->prepare('UPDATE customers SET points = points + ? WHERE id = ?')->execute([$bonus, $customerId]);
    return ['from' => $cur['name'], 'to' => $new['name'], 'bonus' => $bonus, 'color' => $new['color']];
}

/** Last automatic upgrades, read from the points history. */
function upgrade_history(PDO $pdo, int $limit = 50): array {
    $colors = $pdo->query('SELECT name, color FROM loyalty_tiers')->fetchAll(PDO::FETCH_KEY_PAIR);
    $rows = $pdo->query("SELECT p.created_at, p.points AS bonus_points, p.order_id, p.note, c.full_name, c.card_number
                         FROM points_transactions p JOIN customers c ON c.id = p.customer_id
                         WHERE p.type = 'upgrade' ORDER BY p.id DESC LIMIT " . (int)$limit)->fetchAll();
    foreach ($rows as &$r) {
        preg_match('/(\S+) → (\S+)/u', $r['note'], $m);
        $r['from_tier'] = $m[1] ?? '?';
        $r['to_tier']   = $m[2] ?? '?';
        $r['color']     = $colors[$r['to_tier']] ?? '#64748b';
    }
    return $rows;
}

/** After the admin changes the level rules: put every card on the right level (no gifts). */
function recalc_all_tiers(PDO $pdo): void {
    $pdo->exec('UPDATE customers c SET tier_id = (SELECT t.id FROM loyalty_tiers t WHERE t.min_lifetime_pts <= c.lifetime_points
                ORDER BY t.min_lifetime_pts DESC LIMIT 1)');
}
