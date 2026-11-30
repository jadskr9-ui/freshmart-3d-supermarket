<?php
/*
 * Staff door login.
 *   1. Face ID (webcam)  - main way
 *   2. PIN               - small backup button
 * Every try is saved in admin_logins. Wrong PINs are limited per computer.
 */
require __DIR__ . '/../includes/config.php';

$action = $_GET['action'] ?? '';
$pdo    = db();
$in     = json_in();
$ip     = $_SERVER['REMOTE_ADDR'] ?? 'unknown';

function face_count(PDO $pdo): int {
    return (int)$pdo->query('SELECT COUNT(*) FROM admin_faces')->fetchColumn();
}

/** Reads a 128-number face descriptor sent by the browser. */
function read_descriptor($d): array {
    if (!is_array($d) || count($d) !== 128) json_out(['error' => 'No face data received'], 422);
    return array_map('floatval', array_values($d));
}

function face_distance(array $a, array $b): float {
    $sum = 0.0;
    for ($i = 0; $i < 128; $i++) { $x = $a[$i] - $b[$i]; $sum += $x * $x; }
    return sqrt($sum);
}

function log_login(PDO $pdo, ?int $adminId, string $method, bool $ok, string $ip): void {
    $pdo->prepare('INSERT INTO admin_logins (admin_id, method, success, ip) VALUES (?,?,?,?)')
        ->execute([$adminId, $method, $ok ? 1 : 0, $ip]);
}

/** Wrong tries from this computer in the last 5 minutes. */
function recent_fails(PDO $pdo, string $method, string $ip): int {
    $st = $pdo->prepare('SELECT COUNT(*) FROM admin_logins WHERE method=? AND success=0 AND ip=? AND created_at > NOW() - INTERVAL 5 MINUTE');
    $st->execute([$method, $ip]);
    return (int)$st->fetchColumn();
}

function start_admin_session(array $admin): void {
    session_regenerate_id(true);
    $_SESSION['admin_id']   = (int)$admin['id'];
    $_SESSION['admin_name'] = $admin['username'];
}

switch ($action) {

case 'status':
    json_out([
        'logged_in' => is_admin(),
        'name'      => $_SESSION['admin_name'] ?? null,
        'has_face'  => face_count($pdo) > 0,
    ]);

case 'pin_login':
    if (recent_fails($pdo, 'pin', $ip) >= PIN_MAX_TRIES) {
        json_out(['error' => 'Too many wrong PINs. Wait 5 minutes.'], 429);
    }
    $pin = preg_replace('/\D/', '', (string)($in['pin'] ?? ''));
    foreach ($pdo->query('SELECT * FROM admins WHERE pin_hash IS NOT NULL')->fetchAll() as $admin) {
        if (password_verify($pin, $admin['pin_hash'])) {
            log_login($pdo, (int)$admin['id'], 'pin', true, $ip);
            start_admin_session($admin);
            json_out(['ok' => true]);
        }
    }
    log_login($pdo, null, 'pin', false, $ip);
    $left = PIN_MAX_TRIES - recent_fails($pdo, 'pin', $ip);
    json_out(['error' => "Wrong PIN. $left tries left."], 401);

case 'register_face':
    require_admin();
    $desc = read_descriptor($in['descriptor'] ?? null);
    $pdo->prepare('INSERT INTO admin_faces (admin_id, descriptor, label) VALUES (?,?,?)')
        ->execute([$_SESSION['admin_id'], json_encode($desc), substr(trim($in['label'] ?? 'Face'), 0, 100) ?: 'Face']);
    json_out(['ok' => true]);

case 'face_login':
    if (recent_fails($pdo, 'face', $ip) >= 10) json_out(['error' => 'Too many tries. Wait 5 minutes or use the PIN.'], 429);
    $desc = read_descriptor($in['descriptor'] ?? null);
    $rows = $pdo->query('SELECT f.*, a.username FROM admin_faces f JOIN admins a ON a.id=f.admin_id')->fetchAll();
    if (!$rows) json_out(['error' => 'No face registered'], 404);
    $best = null; $bestDist = INF;
    foreach ($rows as $r) {
        $d = face_distance($desc, json_decode($r['descriptor'], true));
        if ($d < $bestDist) { $bestDist = $d; $best = $r; }
    }
    if ($bestDist > FACE_MATCH_DISTANCE) {
        log_login($pdo, null, 'face', false, $ip);
        json_out(['error' => 'Face not recognised', 'distance' => round($bestDist, 3)], 401);
    }
    $pdo->prepare('UPDATE admin_faces SET last_used=NOW() WHERE id=?')->execute([$best['id']]);
    log_login($pdo, (int)$best['admin_id'], 'face', true, $ip);
    start_admin_session(['id' => $best['admin_id'], 'username' => $best['username']]);
    json_out(['ok' => true, 'distance' => round($bestDist, 3)]);

case 'logout':
    $_SESSION = [];
    session_destroy();
    json_out(['ok' => true]);

default:
    json_out(['error' => 'Unknown action'], 400);
}
