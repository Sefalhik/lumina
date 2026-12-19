<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use SensitiveParameter;
use Spatie\Permission\Models\Role;

/**
 * Creates the one administrator of the site, from what a person typed (LUMN-168).
 *
 * Nothing here has a default: the former seeder fell back, without a word, on an address and a password
 * written in a public repository. An account that exists is never changed — neither its password, nor
 * its role.
 */
class AdminAccountService
{
    public const int PASSWORD_MIN_CHARACTERS = 12;

    /** bcrypt reads this many bytes and ignores the rest: a longer password would be cut in silence. */
    public const int PASSWORD_MAX_BYTES = 72;

    private const string ROLE = 'admin';

    public function exists(): bool
    {
        // Through the relation rather than User::role(), which throws as long as the role itself has
        // not been created — the state of every new environment.
        return User::query()->whereRelation('roles', 'name', self::ROLE)->exists();
    }

    /**
     * @throws AdminAccountRefused
     */
    public function create(string $email, string $name, #[SensitiveParameter] string $password): User
    {
        $this->check($email, $name, $password);

        // The account and its role together, or neither: a user left without the role would hold the
        // address, and refuse every later attempt.
        $user = DB::transaction(function () use ($email, $name, $password): User {
            $role = Role::firstOrCreate(['name' => self::ROLE, 'guard_name' => 'web']);
            // Two attempts at the same moment wait for each other here, before the question below.
            Role::query()->whereKey($role->getKey())->lockForUpdate()->first();

            if ($this->exists()) {
                throw self::alreadyExists();
            }
            if (User::query()->whereRaw('lower(email) = lower(?)', [$email])->exists()) {
                throw new AdminAccountRefused('That email address is already used by another account, which was left as it is.');
            }

            $user = new User(['email' => $email, 'name' => $name, 'password' => $password]);
            // Saves it too. The address is the person's own: they are the one typing.
            $user->markEmailAsVerified();
            $user->assignRole($role);

            return $user;
        });

        Log::info('Administrator account created', [
            'service' => self::class,
            'method' => __FUNCTION__,
            'step' => 'created',
            'user_id' => $user->getKey(),
        ]);

        return $user;
    }

    public static function alreadyExists(): AdminAccountRefused
    {
        return new AdminAccountRefused('This environment already has an administrator, which was left as it is.');
    }

    private function check(string $email, string $name, #[SensitiveParameter] string $password): void
    {
        // The rule of the login form. It refuses anything over 254 characters, so the column always fits.
        if (Validator::make(['email' => $email], ['email' => ['required', 'email']])->fails()) {
            throw new AdminAccountRefused('That is not an email address this site can use.');
        }
        if (! mb_check_encoding($name, 'UTF-8') || trim($name) === '' || mb_strlen($name) > 255) {
            throw new AdminAccountRefused('A name is needed, of 255 characters at most.');
        }
        // An arrow key, or a paste gone wrong: invisible when typed, and impossible to type again in a
        // browser. \p{Cc} matches nothing in a text that is not UTF-8, hence the first half.
        if (! mb_check_encoding($password, 'UTF-8') || preg_match('/\p{Cc}/u', $password) === 1) {
            throw new AdminAccountRefused('The password holds a control character. Type it again.');
        }
        if (mb_strlen($password) < self::PASSWORD_MIN_CHARACTERS) {
            throw new AdminAccountRefused(sprintf('The password needs at least %d characters.', self::PASSWORD_MIN_CHARACTERS));
        }
        if (strlen($password) > self::PASSWORD_MAX_BYTES) {
            throw new AdminAccountRefused(sprintf('The password takes at most %d bytes, and an accented letter counts for two.', self::PASSWORD_MAX_BYTES));
        }
    }
}
