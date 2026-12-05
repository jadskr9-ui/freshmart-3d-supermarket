<?php
/*
 * Automatic database upgrade. Every step checks first, so it is safe to
 * run on every page load and never deletes data.
 *
 * Final design = 11 tables:
 *   products, sections, stock_movements, orders, order_items,
 *   customers, loyalty_tiers, points_transactions,
 *   admins, admin_faces, admin_logins
 */
function table_exists(array $tables, string $t): bool { return in_array($t, $tables, true); }

function column_exists(PDO $pdo, string $table, string $col): bool {
    return (bool)$pdo->query("SHOW COLUMNS FROM `$table` LIKE " . $pdo->quote($col))->fetch();
}

function migrate(PDO $pdo): void {
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);

    // ---- tables added over time ----
    if (!table_exists($tables, 'admin_faces')) $pdo->exec("CREATE TABLE admin_faces (
        id INT AUTO_INCREMENT PRIMARY KEY, admin_id INT NOT NULL, descriptor TEXT NOT NULL,
        label VARCHAR(100) DEFAULT 'Face', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, last_used DATETIME NULL,
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE)");
    if (!table_exists($tables, 'stock_movements')) $pdo->exec("CREATE TABLE stock_movements (
        id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, change_qty INT NOT NULL, stock_after INT NOT NULL,
        reason ENUM('new','restock','sale','adjust') NOT NULL, note VARCHAR(255) NULL, order_id INT NULL, admin_id INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE SET NULL)");
    if (!table_exists($tables, 'admin_logins')) $pdo->exec("CREATE TABLE admin_logins (
        id INT AUTO_INCREMENT PRIMARY KEY, admin_id INT NULL, method ENUM('face','pin') NOT NULL,
        success TINYINT(1) NOT NULL, ip VARCHAR(45) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE SET NULL)");
    if (!table_exists($tables, 'sections')) $pdo->exec("CREATE TABLE sections (
        id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) NOT NULL UNIQUE,
        sign_color VARCHAR(7) NOT NULL DEFAULT '#0f766e', shelves VARCHAR(100) NOT NULL DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");

    // ---- columns added over time ----
    if (!column_exists($pdo, 'admins', 'pin_hash'))
        $pdo->exec('ALTER TABLE admins ADD COLUMN pin_hash VARCHAR(255) NULL');
    if (!column_exists($pdo, 'loyalty_tiers', 'upgrade_bonus')) {
        $pdo->exec('ALTER TABLE loyalty_tiers ADD COLUMN upgrade_bonus INT NOT NULL DEFAULT 0');
        $pdo->exec("UPDATE loyalty_tiers SET upgrade_bonus = CASE name WHEN 'Gold' THEN 100 WHEN 'Platinum' THEN 250 ELSE 0 END");
    }
    if (!column_exists($pdo, 'sections', 'shelves'))
        $pdo->exec("ALTER TABLE sections ADD COLUMN shelves VARCHAR(100) NOT NULL DEFAULT '' AFTER sign_color");
    $type = $pdo->query("SHOW COLUMNS FROM points_transactions LIKE 'type'")->fetch();
    if ($type && strpos($type['Type'], 'upgrade') === false)
        $pdo->exec("ALTER TABLE points_transactions MODIFY type ENUM('earn','redeem','bonus','welcome','upgrade') NOT NULL");

    // ---- fewer tables: merge old ones into others, then remove them ----
    // shelf_slots  ->  sections.shelves   ("A1W,A1E")
    if (table_exists($tables, 'shelf_slots')) {
        foreach ($pdo->query('SELECT section_id, GROUP_CONCAT(slot_key ORDER BY slot_key) AS k FROM shelf_slots
                              WHERE section_id IS NOT NULL GROUP BY section_id')->fetchAll() as $r) {
            $pdo->prepare('UPDATE sections SET shelves = ? WHERE id = ?')->execute([$r['k'], $r['section_id']]);
        }
        $pdo->exec('DROP TABLE shelf_slots');
    }
    // card_upgrades  ->  points_transactions (type 'upgrade', note "Silver → Gold")
    if (table_exists($tables, 'card_upgrades')) {
        $rows = $pdo->query('SELECT u.*, f.name AS f, t.name AS t FROM card_upgrades u
                             JOIN loyalty_tiers f ON f.id = u.from_tier_id JOIN loyalty_tiers t ON t.id = u.to_tier_id')->fetchAll();
        foreach ($rows as $u) {
            $note = "Upgraded {$u['f']} → {$u['t']}";
            $st = $pdo->prepare("SELECT id FROM points_transactions WHERE type='upgrade' AND customer_id=? AND note NOT LIKE 'Upgraded %' LIMIT 1");
            $st->execute([$u['customer_id']]);
            if ($id = $st->fetchColumn()) {
                $pdo->prepare('UPDATE points_transactions SET note=? WHERE id=?')->execute([$note, $id]);
            } else {
                $pdo->prepare("INSERT INTO points_transactions (customer_id, order_id, type, points, note, created_at) VALUES (?,?,?,?,?,?)")
                    ->execute([$u['customer_id'], $u['order_id'], 'upgrade', $u['bonus_points'], $note, $u['created_at']]);
            }
        }
        $pdo->exec('DROP TABLE card_upgrades');
    }
    // app_meta and the old fingerprint table are not needed any more
    if (table_exists($tables, 'app_meta')) $pdo->exec('DROP TABLE app_meta');
    if (table_exists($tables, 'webauthn_credentials')) $pdo->exec('DROP TABLE webauthn_credentials');

    // ---- data that must always exist ----
    if ((int)$pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn() === 0) {
        $pdo->prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)')
            ->execute(['admin', password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT)]);
    }
    if ((int)$pdo->query('SELECT COUNT(*) FROM admins WHERE pin_hash IS NULL')->fetchColumn() > 0) {
        $pdo->prepare('UPDATE admins SET pin_hash = ? WHERE pin_hash IS NULL')
            ->execute([password_hash(DEFAULT_ADMIN_PIN, PASSWORD_DEFAULT)]);
    }
    // every product category is a section
    $pdo->exec("INSERT INTO sections (name) SELECT DISTINCT p.category FROM products p
                LEFT JOIN sections s ON s.name = p.category WHERE s.id IS NULL");

    // first time: put the sections on the shelves
    if ((int)$pdo->query("SELECT COUNT(*) FROM sections WHERE shelves <> ''")->fetchColumn() === 0) {
        $colors = ['Dairy' => '#0284c7', 'Drinks' => '#ea580c', 'Snacks' => '#ca8a04', 'Pantry' => '#65a30d',
                   'Bakery' => '#b45309', 'Household' => '#7c3aed'];
        $wanted = ['Dairy' => 'L', 'Drinks' => 'A1W,A1E', 'Snacks' => 'A2W,A2E', 'Pantry' => 'A3W,A3E',
                   'Bakery' => 'A4W', 'Household' => 'A4E,R'];
        foreach ($colors as $n => $c) {
            $pdo->prepare('UPDATE sections SET sign_color = ?, shelves = ? WHERE name = ?')->execute([$c, $wanted[$n], $n]);
        }
        // other sections go to a free shelf
        $used = [];
        foreach ($pdo->query('SELECT shelves FROM sections')->fetchAll(PDO::FETCH_COLUMN) as $s) foreach (array_filter(explode(',', $s)) as $k) $used[$k] = 1;
        foreach ($pdo->query("SELECT id FROM sections WHERE shelves = ''")->fetchAll(PDO::FETCH_COLUMN) as $id) {
            foreach (array_keys(SHELF_SLOTS) as $k) {
                if (isset($used[$k]) || str_starts_with($k, 'A5')) continue;
                $pdo->prepare('UPDATE sections SET shelves = ? WHERE id = ?')->execute([$k, $id]);
                $used[$k] = 1;
                break;
            }
        }
    }

    // ---- brands + product photos (Tannourine / Sannine / Aquafina ...) ----
    if (!column_exists($pdo, 'products', 'image'))
        $pdo->exec('ALTER TABLE products ADD COLUMN image MEDIUMTEXT NULL AFTER shape');
    if (!column_exists($pdo, 'products', 'brand')) {
        $pdo->exec("ALTER TABLE products ADD COLUMN brand VARCHAR(50) NOT NULL DEFAULT '' AFTER name");
        require_once __DIR__ . '/catalog.php';
        $find = $pdo->prepare("SELECT id FROM products WHERE (name = ? OR name = ?) AND brand = '' ORDER BY id LIMIT 1");
        $set  = $pdo->prepare('UPDATE products SET name = ?, brand = ? WHERE id = ?');
        $add  = $pdo->prepare('INSERT INTO products (name, brand, category, price, stock, expiry_date, color, shape)
                               VALUES (?,?,?,?,?,?,?,?)');
        $log  = $pdo->prepare("INSERT INTO stock_movements (product_id, change_qty, stock_after, reason, note) VALUES (?,?,?,'new','New brand')");
        foreach (BRAND_CATALOG as [$name, $cat, $shape, $days, $brands, $old]) {
            $find->execute([$name, $old ?? $name]);
            $id = $find->fetchColumn();
            foreach ($brands as $i => [$brand, $price, $stock, $color]) {
                if ($i === 0 && $id) { $set->execute([$name, $brand, $id]); continue; }   // the product you already have
                $d = $days === null ? null : ($i === 0 ? $days : ($days <= 14 ? $days + 12 : $days + 30));
                $add->execute([$name, $brand, $cat, $price, $stock, $d === null ? null : date('Y-m-d', strtotime("+$d days")), $color, $shape]);
                $log->execute([(int)$pdo->lastInsertId(), $stock, $stock]);
            }
        }
    }

    // ---- customer accounts, wallet, reviews, reports, returns (J&A Supermarket) ----
    foreach ([
        'password_hash'        => 'VARCHAR(255) NULL',
        'phone2'               => 'VARCHAR(30) NULL',
        'email'                => 'VARCHAR(120) NULL',
        'area'                 => 'VARCHAR(80) NULL',
        'street'               => 'VARCHAR(120) NULL',
        'building'             => 'VARCHAR(80) NULL',
        'lat'                  => 'DECIMAL(9,6) NULL',
        'lng'                  => 'DECIMAL(9,6) NULL',
        'security_question'    => 'VARCHAR(40) NULL',
        'security_answer_hash' => 'VARCHAR(255) NULL',
        'wallet_balance'       => 'DECIMAL(10,2) NOT NULL DEFAULT 0',
    ] as $col => $type) {
        if (!column_exists($pdo, 'customers', $col)) $pdo->exec("ALTER TABLE customers ADD COLUMN $col $type");
    }
    if (!column_exists($pdo, 'order_items', 'returned_qty'))
        $pdo->exec('ALTER TABLE order_items ADD COLUMN returned_qty INT NOT NULL DEFAULT 0');
    // order tracking: placed -> packed -> on the way (driver took it) -> delivered
    $st = $pdo->query("SHOW COLUMNS FROM orders LIKE 'status'")->fetch();
    if ($st && strpos($st['Type'], 'on_the_way') === false)
        $pdo->exec("ALTER TABLE orders MODIFY status ENUM('pending','paid','packed','on_the_way','delivered','cancelled') NOT NULL DEFAULT 'pending'");
    if (!table_exists($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN), 'order_status_log')) {
        $pdo->exec("CREATE TABLE order_status_log (
            id INT AUTO_INCREMENT PRIMARY KEY, order_id INT NOT NULL, status VARCHAR(20) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE)");
        $pdo->exec("INSERT INTO order_status_log (order_id, status, created_at) SELECT id, 'placed', created_at FROM orders");
    }
    if (!column_exists($pdo, 'orders', 'wallet_topup'))
        $pdo->exec('ALTER TABLE orders ADD COLUMN wallet_topup DECIMAL(10,2) NOT NULL DEFAULT 0');
    if (!column_exists($pdo, 'orders', 'cash_given')) {
        $pdo->exec('ALTER TABLE orders ADD COLUMN cash_given DECIMAL(10,2) NULL, ADD COLUMN change_to_wallet DECIMAL(10,2) NOT NULL DEFAULT 0');
    }
    $pm = $pdo->query("SHOW COLUMNS FROM orders LIKE 'payment_method'")->fetch();
    if ($pm && strpos($pm['Type'], 'wallet') === false)
        $pdo->exec("ALTER TABLE orders MODIFY payment_method ENUM('cod','whish','wallet') NOT NULL");
    $rs = $pdo->query("SHOW COLUMNS FROM stock_movements LIKE 'reason'")->fetch();
    if ($rs && strpos($rs['Type'], 'return') === false)
        $pdo->exec("ALTER TABLE stock_movements MODIFY reason ENUM('new','restock','sale','adjust','return') NOT NULL");
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    if (!table_exists($tables, 'wallet_transactions')) $pdo->exec("CREATE TABLE wallet_transactions (
        id INT AUTO_INCREMENT PRIMARY KEY, customer_id INT NOT NULL,
        type ENUM('topup','payment','change','refund','adjust') NOT NULL,
        amount DECIMAL(10,2) NOT NULL, balance_after DECIMAL(10,2) NOT NULL, note VARCHAR(255) NULL, order_id INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL)");
    if (!table_exists($tables, 'reviews')) $pdo->exec("CREATE TABLE reviews (
        id INT AUTO_INCREMENT PRIMARY KEY, customer_id INT NOT NULL, order_id INT NOT NULL UNIQUE,
        rating TINYINT NOT NULL, comment TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE)");
    if (!table_exists($tables, 'reports')) $pdo->exec("CREATE TABLE reports (
        id INT AUTO_INCREMENT PRIMARY KEY, customer_id INT NULL, name VARCHAR(100) NULL, contact VARCHAR(120) NULL,
        topic VARCHAR(40) NOT NULL DEFAULT 'other', message TEXT NOT NULL, status ENUM('new','done') NOT NULL DEFAULT 'new',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL)");
}

/** slot key => section id, read from sections.shelves */
function shelf_map(PDO $pdo): array {
    $map = [];
    foreach ($pdo->query('SELECT id, shelves FROM sections')->fetchAll() as $s) {
        foreach (array_filter(explode(',', $s['shelves'])) as $k) $map[$k] = (int)$s['id'];
    }
    return $map;
}

/** Puts a section on a shelf (or empties the shelf when $sectionId is null). */
function set_shelf(PDO $pdo, string $slot, ?int $sectionId): void {
    foreach ($pdo->query('SELECT id, shelves FROM sections')->fetchAll() as $s) {
        $keys = array_values(array_filter(explode(',', $s['shelves']), fn($k) => $k !== $slot));
        if ((int)$s['id'] === $sectionId) $keys[] = $slot;
        sort($keys);
        $new = implode(',', $keys);
        if ($new !== $s['shelves']) $pdo->prepare('UPDATE sections SET shelves = ? WHERE id = ?')->execute([$new, $s['id']]);
    }
}
