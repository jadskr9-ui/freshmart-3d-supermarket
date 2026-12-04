<?php
// ================= Settings =================
define('DB_HOST', 'localhost');
define('DB_NAME', 'supermarket3d');
define('DB_USER', 'root');
define('DB_PASS', '');              // XAMPP default: empty password

define('STORE_NAME', 'J&A Supermarket');
define('WHISH_STORE_NUMBER', '+961 70 123 456'); // number customers send Whish Money to
define('CURRENCY', '$');

// Automatic sale: products this many days (or fewer) from expiry go to the sale corner.
// days left => discount percent (checked from top to bottom)
const SALE_RULES = [
    2 => 50,   // 0-2 days left  : 50% off
    4 => 35,   // 3-4 days left  : 35% off
    7 => 20,   // 5-7 days left  : 20% off
];

// Loyalty card
define('POINTS_PER_DOLLAR', 10);    // Silver earns 10 points per $1 (Gold x1.5, Platinum x2 - see loyalty_tiers table)
define('POINTS_PER_DOLLAR_OFF', 100); // 100 points = $1 discount
define('WELCOME_POINTS', 50);       // gift for a new card

// Face ID: how close two faces must be to match (smaller = stricter, 0.6 is face-api's default)
define('FACE_MATCH_DISTANCE', 0.5);

// Admin PIN (backup to Face ID). Used only to create the first PIN; it is
// stored hashed in the database and can be changed in the admin panel.
define('DEFAULT_ADMIN_PIN', '1234');   // change it in the admin panel after the first login
define('PIN_MAX_TRIES', 5);          // wrong PINs allowed per 5 minutes (per computer)

// Shelf spots in the 3D store (key => name shown in "Edit store")
const SHELF_SLOTS = [
    'L'   => 'Left wall',
    'A1W' => 'Aisle 1 – left side',  'A1E' => 'Aisle 1 – right side',
    'A2W' => 'Aisle 2 – left side',  'A2E' => 'Aisle 2 – right side',
    'A3W' => 'Aisle 3 – left side',  'A3E' => 'Aisle 3 – right side',
    'A4W' => 'Aisle 4 – left side',  'A4E' => 'Aisle 4 – right side',
    'R'   => 'Right wall',
    'A5W' => 'Free spot – new shelf (left side)', 'A5E' => 'Free spot – new shelf (right side)',
];

// ============================================
session_start();

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO(
            'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER, DB_PASS,
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
             PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
        );
        require_once __DIR__ . '/migrate.php';
        migrate($pdo);       // upgrades an older database without losing data
    }
    return $pdo;
}

function json_out($data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data);
    exit;
}

function json_in(): array {
    $data = json_decode(file_get_contents('php://input'), true);
    return is_array($data) ? $data : [];
}

function is_admin(): bool {
    return !empty($_SESSION['admin_id']);
}

function require_admin(): void {
    if (!is_admin()) json_out(['error' => 'Admin access only'], 401);
}

/** Days until expiry (null if the product does not expire). */
function days_left(?string $expiry): ?int {
    if (!$expiry) return null;
    $today = new DateTime('today');
    $exp   = new DateTime($expiry);
    return (int)$today->diff($exp)->format('%r%a');
}

/** Discount percent the product gets automatically (0 = not on sale). */
function sale_percent(?int $days): int {
    if ($days === null || $days < 0) return 0;
    foreach (SALE_RULES as $maxDays => $pct) {
        if ($days <= $maxDays) return $pct;
    }
    return 0;
}

/** Adds days_left, expired, on_sale, discount and final_price to a product row. */
function decorate_product(array $p): array {
    $days = days_left($p['expiry_date']);
    $pct  = sale_percent($days);
    $p['id']          = (int)$p['id'];
    $p['price']       = (float)$p['price'];
    $p['stock']       = (int)$p['stock'];
    $p['days_left']   = $days;
    $p['expired']     = $days !== null && $days < 0;
    $p['on_sale']     = $pct > 0;
    $p['discount']    = $pct;
    $p['final_price'] = round($p['price'] * (100 - $pct) / 100, 2);
    return $p;
}

/** Writes one line in the stock history. */
function log_stock(PDO $pdo, int $productId, int $change, string $reason, ?string $note = null, ?int $orderId = null): void {
    $st = $pdo->prepare('SELECT stock FROM products WHERE id = ?');
    $st->execute([$productId]);
    $pdo->prepare('INSERT INTO stock_movements (product_id, change_qty, stock_after, reason, note, order_id, admin_id) VALUES (?,?,?,?,?,?,?)')
        ->execute([$productId, $change, (int)$st->fetchColumn(), $reason, $note, $orderId, $_SESSION['admin_id'] ?? null]);
}

function b64url_encode(string $bin): string {
    return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
}

function b64url_decode(string $s): string {
    $s = strtr($s, '-_', '+/');
    return base64_decode($s . str_repeat('=', (4 - strlen($s) % 4) % 4));
}
