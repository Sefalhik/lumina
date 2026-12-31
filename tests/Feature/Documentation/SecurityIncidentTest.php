<?php

declare(strict_types=1);

namespace Tests\Feature\Documentation;

use App\Models\User;
use App\Services\Auth\AdminAccountService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\Concerns\UsesTemporaryDirectory;
use Tests\Support\Documentation\DocumentationChecks;
use Tests\Support\Documentation\SecretSources;
use Tests\TestCase;

/**
 * The procedure read on the worst day (LUMN-169): a secret it does not name is a secret nobody replaces, and a command
 * that no longer works is found out with the site closed.
 *
 * How a secret is found is SecretSourcesTest's, and what a full row is, DocumentationChecksTest's. The shell commands
 * run in scripts/__tests__/incident-commands.test.js.
 */
class SecurityIncidentTest extends TestCase
{
    use RefreshDatabase, UsesTemporaryDirectory;

    /** The one database the commands of the document may empty here, whatever the environment says. */
    private const string TEST_DATABASE = 'cardascia_it_test';

    private const array EMPTIED = ['sessions', 'password_reset_tokens', 'personal_access_tokens', 'cache'];

    private function read(string $path): string
    {
        $content = file_get_contents(base_path($path));
        $this->assertIsString($content);

        return $content;
    }

    /** @return array<string, array{string, string}> the files a secret can be born in, and one it is known to hold */
    public static function sources(): array
    {
        return [
            'the environment file' => ['.env.example', 'APP_KEY'],
            'the workflows' => ['.github/workflows/*.y*ml', 'DEPLOY_SSH_KEY'],
            'the keys the documentation has made' => ['docs/{,*/}*.md', 'id_ed25519_github'],
        ];
    }

    #[DataProvider('sources')]
    public function test_every_secret_of_the_project_says_where_it_lives_and_how_it_changes(string $files, string $known): void
    {
        $sources = new SecretSources;
        $secrets = [];
        foreach (glob(base_path($files), GLOB_BRACE) ?: [] as $file) {
            $content = $this->read(substr($file, strlen(base_path()) + 1));
            $secrets = [...$secrets, ...match (pathinfo($file, PATHINFO_EXTENSION)) {
                'example' => array_keys($sources->credentials($content)),
                'yml', 'yaml' => $sources->inWorkflow($content),
                default => $sources->keysMadeIn($content),
            }];
        }

        // Files that moved would leave their secrets out in silence.
        $this->assertContains($known, $secrets);
        $this->assertSame(
            [],
            new DocumentationChecks()->secretsWithoutRow($secrets, $this->read('docs/security-incident.md')),
            'These secrets have no full row in docs/security-incident.md, "3. Replace": where each lives, how to change it, what that breaks.',
        );
    }

    public function test_the_administrator_is_made_anew_and_nothing_of_before_opens_the_site(): void
    {
        $before = $this->administrator('before@example.test');
        $member = User::factory()->create();
        $member->assignRole(Role::findOrCreate('member', 'web'));
        $before->assignRole('member');
        $this->fillWhatOpensTheSite($before);

        $this->runTheCommands();

        $this->assertSame([$member->id], User::query()->pluck('id')->all());
        $this->assertSame([$member->id], DB::table('model_has_roles')->pluck('model_id')->all());
        $this->assertNothingOpensTheSite();

        // The same address: nothing of the former account is in the way.
        $this->artisan('admin:create')
            ->expectsQuestion('Email address', 'before@example.test')
            ->expectsQuestion('Name', 'After')
            ->expectsQuestion('Password', 'another long enough password')
            ->expectsQuestion('Password, once more', 'another long enough password')
            ->assertSuccessful();
        $after = User::query()->where('email', 'before@example.test')->sole();
        $this->assertFalse(Hash::check('a long enough password', $after->password));
        $this->assertNull($after->two_factor_secret);
        $this->assertNull($after->two_factor_confirmed_at);
    }

    public function test_every_administrator_goes_when_there_are_several(): void
    {
        $this->administrator('one@example.test');
        User::factory()->create()->assignRole('admin');

        $this->runTheCommands();

        $this->assertSame(0, User::query()->count());
        $this->assertSame(0, DB::table('model_has_roles')->count());
    }

    public function test_without_an_administrator_nobody_is_deleted_and_the_sessions_are_closed_all_the_same(): void
    {
        // Run twice, or after an attempt stopped halfway.
        $member = User::factory()->create();
        $this->fillWhatOpensTheSite($member);

        $this->runTheCommands();
        $this->runTheCommands();

        $this->assertSame([$member->id], User::query()->pluck('id')->all());
        $this->assertNothingOpensTheSite();
    }

    public function test_a_new_key_goes_through_the_link_and_leaves_the_rest_of_the_file_alone(): void
    {
        $shared = $this->linkedEnvironmentFile('APP_KEY='.config('app.key'));

        $this->artisan('key:generate --force')->expectsOutputToContain('Application key set successfully')->assertSuccessful();

        $this->assertTrue(is_link("{$this->temporaryDirectory()}/release/.env"));
        $variables = new SecretSources()->variables((string) file_get_contents($shared));
        $this->assertSame(['APP_ENV', 'APP_KEY', 'DB_PASSWORD'], array_keys($variables));
        $this->assertSame('kept', $variables['DB_PASSWORD']);
        $this->assertSame(config('app.key'), $variables['APP_KEY']);
        $this->assertStringStartsWith('base64:', $variables['APP_KEY']);
    }

    public function test_a_key_the_release_was_not_built_with_is_refused_in_words_alone(): void
    {
        // What the document warns of: the exit status says that all went well.
        $shared = $this->linkedEnvironmentFile('APP_KEY=base64:another');
        $before = file_get_contents($shared);

        $this->artisan('key:generate --force')->doesntExpectOutputToContain('successfully')->assertSuccessful();

        $this->assertSame($before, file_get_contents($shared));
    }

    private function administrator(string $email): User
    {
        $user = app(AdminAccountService::class)->create($email, 'Before', 'a long enough password');
        $user->forceFill(['two_factor_secret' => 'exposed', 'two_factor_confirmed_at' => '2026-12-01 08:00:00'])->save();

        return $user;
    }

    private function fillWhatOpensTheSite(User $user): void
    {
        DB::table('sessions')->insert(['id' => 'open', 'user_id' => $user->id, 'payload' => '', 'last_activity' => 1]);
        DB::table('password_reset_tokens')->insert(['email' => $user->email, 'token' => 'x']);
        DB::table('personal_access_tokens')->insert(['tokenable_type' => User::class, 'tokenable_id' => $user->id, 'name' => 'x', 'token' => 'x']);
        DB::table('cache')->insert(['key' => 'x', 'value' => 'x', 'expiration' => 1]);
        foreach (self::EMPTIED as $table) {
            $this->assertSame(1, DB::table($table)->count(), $table);
        }
    }

    private function assertNothingOpensTheSite(): void
    {
        foreach (self::EMPTIED as $table) {
            $this->assertSame(0, DB::table($table)->count(), $table);
        }
    }

    /** Those of the document itself, but for its transaction: the test has its own, which takes everything back. */
    private function runTheCommands(): void
    {
        $this->assertSame(self::TEST_DATABASE, DB::connection()->getDatabaseName());
        $this->assertSame(1, preg_match_all('/^```sql\nBEGIN;\n(.+?)COMMIT;\n```$/ms', $this->read('docs/security-incident.md'), $blocks));

        DB::unprepared($blocks[1][0]);
    }

    /** An environment file as a release has it, a link to the shared one; the application of the test uses it. */
    private function linkedEnvironmentFile(string $key): string
    {
        $directory = $this->temporaryDirectory();
        mkdir("{$directory}/release");
        file_put_contents("{$directory}/shared.env", "APP_ENV=production\n{$key}\nDB_PASSWORD=\"kept\"\n");
        symlink("{$directory}/shared.env", "{$directory}/release/.env");
        $this->app->useEnvironmentPath("{$directory}/release");

        return "{$directory}/shared.env";
    }
}
