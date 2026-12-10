<?php
/*
 * Staff login with the staff PIN (admin.html).
 * Every try is saved in admin_logins. Wrong PINs are limited per computer.
 */
require __DIR__ . '/../includes/config.php';

$action = $_GET['action'] ?? '';
$pdo    = db();
$in     = json_in();
$ip     = $_SERVER['REMOTE_ADDR'] ?? 'unknown';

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

case 'logout':
    $_SESSION = [];
    session_destroy();
    json_out(['ok' => true]);

default:
    json_out(['error' => 'Unknown action'], 400);
}
