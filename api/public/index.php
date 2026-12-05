<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function respond(int $status, array $data): never
{
    http_response_code($status);
    $json = json_encode($data, JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        $json = json_encode(['message' => 'Internal server payload error.']);
        http_response_code(500);
    }
    echo $json;
    exit;
}

function body(): array
{
    $input = file_get_contents('php://input');
    if (trim($input) === '') {
        return [];
    }
    $data = json_decode($input, true);
    if (!is_array($data)) {
        respond(400, ['message' => 'A valid JSON request body is required.']);
    }
    return $data;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;

    $config = require dirname(__DIR__) . '/config.php';
    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $config['db_host'], $config['db_name']);
    $pdo = new PDO($dsn, $config['db_user'], $config['db_password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}

function publicUser(array $user): array
{
    return [
        'id' => (int) $user['id'],
        'fullName' => $user['full_name'] ?? '',
        'email' => $user['email'] ?? '',
        'role' => $user['role'] ?? '',
        'status' => $user['status'] ?? '',
    ];
}

function bearerToken(): string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/^Bearer\s+(.+)$/i', $header, $matches)) return $matches[1];
    respond(401, ['message' => 'Sign in to continue.']);
}

function currentUser(): array
{
    $token = bearerToken();
    // Replaced database specific UTC_TIMESTAMP() check with standard placeholder binding for synchronization
    $stmt = db()->prepare('SELECT u.* FROM users u JOIN auth_tokens t ON t.user_id = u.id WHERE t.token_hash = ? AND t.expires_at > ? AND u.status = \'active\' LIMIT 1');
    $stmt->execute([hash('sha256', $token), gmdate('Y-m-d H:i:s')]);
    $user = $stmt->fetch();
    if (!$user) respond(401, ['message' => 'Your session has expired. Please sign in again.']);
    return $user;
}

function requireAdministrator(): array
{
    $user = currentUser();
    if ($user['role'] !== 'admin') {
        respond(403, ['message' => 'Administrator access is required.']);
    }
    return $user;
}

try {
    $route = trim((string) ($_GET['route'] ?? ''), '/');
    $method = $_SERVER['REQUEST_METHOD'];

    if ($route === 'health' && $method === 'GET') {
        db()->query('SELECT 1');
        respond(200, ['status' => 'ok']);
    }

    if ($route === 'register' && $method === 'POST') {
        $input = body();
        $name = trim((string) ($input['fullName'] ?? ''));
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $password = (string) ($input['password'] ?? '');
        $role = (string) ($input['role'] ?? '');

        if ($name === '' || mb_strlen($name) > 120) respond(422, ['message' => 'Enter a name of up to 120 characters.']);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) respond(422, ['message' => 'Enter a valid email address.']);
        if (strlen($password) < 10) respond(422, ['message' => 'Use a password with at least 10 characters.']);
        if (!in_array($role, ['reporter', 'investigator', 'admin'], true)) respond(422, ['message' => 'Select a valid role.']);

        if ($role === 'admin') respond(403, ['message' => 'Administrator accounts are created by an existing administrator.']);
        $status = $role === 'investigator' ? 'pending' : 'active';

        try {
            $stmt = db()->prepare('INSERT INTO users (full_name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)');
            $stmt->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT), $role, $status]);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') respond(409, ['message' => 'An account with this email already exists.']);
            throw $error;
        }

        $message = $status === 'pending'
            ? 'Registration received. An administrator must approve your investigator account before sign-in.'
            : 'Account created. You can now sign in.';
        respond(201, ['message' => $message, 'status' => $status]);
    }

    if ($route === 'login' && $method === 'POST') {
        $input = body();
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $password = (string) ($input['password'] ?? '');
        $role = (string) ($input['role'] ?? '');
        
        if (!in_array($role, ['reporter', 'investigator', 'admin'], true)) respond(422, ['message' => 'Select a valid role.']);
        
        $stmt = db()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        
        if (!$user || !password_verify($password, $user['password_hash'])) respond(401, ['message' => 'Email or password is incorrect.']);
        if ($user['role'] !== $role) respond(403, ['message' => 'Select the role assigned to your account and try again.']);
        if ($user['status'] === 'pending') respond(403, ['message' => 'Your account is awaiting administrator approval.']);
        if ($user['status'] !== 'active') respond(403, ['message' => 'This account is disabled. Contact an administrator.']);

        $token = bin2hex(random_bytes(32));
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 60 * 60 * 24 * 7);
        $stmt = db()->prepare('INSERT INTO auth_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)');
        $stmt->execute([(int) $user['id'], hash('sha256', $token), $expiresAt]);
        respond(200, ['token' => $token, 'user' => publicUser($user)]);
    }

    if ($route === 'logout' && $method === 'POST') {
        $token = bearerToken();
        $stmt = db()->prepare('DELETE FROM auth_tokens WHERE token_hash = ?');
        $stmt->execute([hash('sha256', $token)]);
        respond(200, ['message' => 'Signed out.']);
    }

    if ($route === 'me' && $method === 'GET') {
        respond(200, ['user' => publicUser(currentUser())]);
    }

    if ($route === 'admin/pending-accounts' && $method === 'GET') {
        requireAdministrator();
        $stmt = db()->query("SELECT id, full_name, email, role FROM users WHERE role = 'investigator' AND status = 'pending' ORDER BY created_at ASC");
        $users = array_map(static fn (array $user): array => [
            'id' => (int) $user['id'],
            'fullName' => $user['full_name'],
            'email' => $user['email'],
            'role' => $user['role'],
        ], $stmt->fetchAll());
        respond(200, ['users' => $users]);
    }

    if ($route === 'admin/setup-status' && $method === 'GET') {
        $stmt = db()->query("SELECT EXISTS(SELECT 1 FROM users WHERE role = 'admin') AS admin_exists");
        respond(200, ['adminExists' => (bool) $stmt->fetchColumn()]);
    }

    if ($route === 'admin/create-account' && $method === 'POST') {
        $input = body();
        $name = trim((string) ($input['fullName'] ?? ''));
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $password = (string) ($input['password'] ?? '');

        if ($name === '' || mb_strlen($name) > 120) respond(422, ['message' => 'Enter a name of up to 120 characters.']);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) respond(422, ['message' => 'Enter a valid email address.']);
        if (strlen($password) < 10) respond(422, ['message' => 'Use a password with at least 10 characters.']);

        $adminExists = (int) db()->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn() > 0;
        $bootstrapLockAcquired = false;
        if ($adminExists) {
            requireAdministrator();
        } else {
            $lock = db()->query("SELECT GET_LOCK('incident_reporting_admin_bootstrap', 10)")->fetchColumn();
            if ((int) $lock !== 1) {
                respond(503, ['message' => 'Administrator setup is busy. Please try again.']);
            }
            $bootstrapLockAcquired = true;
            $adminExists = (int) db()->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn() > 0;
            if ($adminExists) {
                db()->query("SELECT RELEASE_LOCK('incident_reporting_admin_bootstrap')");
                respond(409, ['message' => 'The first administrator has already been created. Please sign in.']);
            }
        }

        try {
            $stmt = db()->prepare("INSERT INTO users (full_name, email, password_hash, role, status) VALUES (?, ?, ?, 'admin', 'active')");
            $stmt->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $error) {
            if ($bootstrapLockAcquired) {
                db()->query("SELECT RELEASE_LOCK('incident_reporting_admin_bootstrap')");
            }
            if ($error->getCode() === '23000') respond(409, ['message' => 'An account with this email already exists.']);
            throw $error;
        }

        if ($bootstrapLockAcquired) {
            db()->query("SELECT RELEASE_LOCK('incident_reporting_admin_bootstrap')");
        }
        respond(201, ['message' => 'Administrator account created. You can now sign in.']);
    }

    if ($route === 'admin/approve-account' && $method === 'POST') {
        requireAdministrator();
        $input = body();
        $userId = filter_var($input['userId'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($userId === false) respond(422, ['message' => 'A valid account ID is required.']);

        $stmt = db()->prepare("UPDATE users SET status = 'active' WHERE id = ? AND role = 'investigator' AND status = 'pending'");
        $stmt->execute([$userId]);
        if ($stmt->rowCount() !== 1) {
            respond(409, ['message' => 'This investigator account is no longer awaiting approval.']);
        }
        respond(200, ['message' => 'Investigator account approved.']);
    }

    respond(404, ['message' => 'Endpoint not found.']);
} catch (PDOException $error) {
    error_log($error->getMessage());
    respond(500, ['message' => 'Could not connect to the database. Check the API database configuration and import api/database/setup.sql.']);
} catch (Throwable $error) {
    error_log($error->getMessage());
    respond(500, ['message' => 'The server could not complete the request.']);
}
