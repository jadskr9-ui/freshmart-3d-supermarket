<?php
// GET api/products.php  -> products that can be sold + how the store is arranged
require __DIR__ . '/../includes/config.php';

try {
    $pdo  = db();
    $rows = $pdo->query('SELECT * FROM products ORDER BY category, name')->fetchAll();
    $layout = [];
    foreach ($pdo->query('SELECT name, sign_color, shelves FROM sections')->fetchAll() as $s) {
        foreach (array_filter(explode(',', $s['shelves'])) as $slot) {
            $layout[] = ['slot' => $slot, 'section' => $s['name'], 'color' => $s['sign_color']];
        }
    }
    $colors = $pdo->query('SELECT name, sign_color FROM sections')->fetchAll(PDO::FETCH_KEY_PAIR);
} catch (PDOException $e) {
    json_out(['error' => 'Database not ready. Import database/supermarket.sql first. (' . $e->getMessage() . ')'], 500);
}

$products = [];
foreach ($rows as $r) {
    $p = decorate_product($r);
    if ($p['expired'] || $p['stock'] <= 0) continue;   // expired items are removed from shelves
    $products[] = $p;
}

json_out([
    'store'    => STORE_NAME,
    'currency' => CURRENCY,
    'whish'    => WHISH_STORE_NUMBER,
    'is_admin' => is_admin(),
    'layout'   => $layout,          // [{slot:'A1W', section:'Drinks', color:'#...'}]
    'colors'   => $colors,          // section name => sign colour
    'products' => $products,
]);
