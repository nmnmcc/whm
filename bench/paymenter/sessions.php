<?php
// Signs in the administrator and all customers as Paymenter does it, and prints their cookies.
require '/app/vendor/autoload.php';
$app = require '/app/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\User;
use App\Models\UserSession;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Support\Str;

$cookie = config('session.cookie');
$encrypter = app('encrypter');
$guard = Auth::guard('web');

$signIn = function (User $user) use ($cookie, $encrypter, $guard): string {
    $device = UserSession::create([
        'user_id' => $user->id,
        'ip_address' => '127.0.0.1',
        'user_agent' => '',
        'last_activity' => now(),
        'expires_at' => now()->addDay(),
    ]);
    $session = app('session')->driver();
    $session->setId(Str::random(40));
    $session->flush();
    $session->put('_token', Str::random(40));
    $session->put('user_session', $device->ulid);
    $session->put($guard->getName(), $user->getAuthIdentifier());
    $session->save();
    $value = CookieValuePrefix::create($cookie, $encrypter->getKey()) . $session->getId();

    return $cookie . '=' . rawurlencode($encrypter->encrypt($value, false));
};

// The administrator is the first user, and the customers follow in the order of their numbers.
echo json_encode(User::orderBy('id')->get()->map($signIn));
