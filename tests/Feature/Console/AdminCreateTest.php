<?php

declare(strict_types=1);

namespace Tests\Feature\Console;

use App\Models\User;
use App\Services\Auth\AdminAccountService;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\PendingCommand;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Console\Exception\MissingInputException;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;
use Tests\Concerns\AssertsLogs;
use Tests\TestCase;

/**
 * `admin:create` asks a person, and creates the administrator from the answers (LUMN-168). The rules are
 * AdminAccountServiceTest's; here, that each answer reaches them and that a refusal leaves as a failure.
 */
class AdminCreateTest extends TestCase
{
    use AssertsLogs, RefreshDatabase;

    private const string EMAIL = 'someone@example.test';

    private const string PASSWORD = 'a long enough password';

    /** Its spaces belong to it: only a real terminal shows whether one is lost on the way. */
    private const string SPACED_PASSWORD = ' spaces belong to it ';

    /** What the real process below commits, outside the transaction of the test. */
    private const string PROCESS_EMAIL = 'admin-create-process@example.test';

    private function create(string $email = self::EMAIL, string $name = 'Someone', string $password = self::PASSWORD, ?string $again = null): PendingCommand
    {
        $command = $this->artisan('admin:create');
        $this->assertInstanceOf(PendingCommand::class, $command);

        return $command
            ->expectsQuestion('Email address', $email)
            ->expectsQuestion('Name', $name)
            ->expectsQuestion('Password', $password)
            ->expectsQuestion('Password, once more', $again ?? $password);
    }

    public function test_the_answers_make_an_administrator_who_still_has_to_enrol_a_second_factor(): void
    {
        $this->create()
            ->expectsOutputToContain('at least 12 characters. It is not shown')
            ->expectsOutputToContain('Administrator created')
            ->expectsOutputToContain('enrol the second factor')
            ->expectsOutputToContain(route('login', ['lang' => config('app.locale')]))
            ->doesntExpectOutputToContain(self::PASSWORD)
            ->assertSuccessful()
            ->run();

        $admin = User::query()->sole();
        $this->assertSame([self::EMAIL, 'Someone'], [$admin->email, $admin->name]);
        $this->assertTrue(Hash::check(self::PASSWORD, $admin->password));

        // The seam with the login: the account opens the door, and the admin area sends it to enrol.
        $this->post(route('login', ['lang' => 'fr']), ['email' => self::EMAIL, 'password' => self::PASSWORD])->assertRedirect();
        $this->assertAuthenticatedAs($admin);
        $this->get(route('admin.dashboard', ['lang' => 'fr']))->assertRedirect(route('two-factor.setup', ['lang' => 'fr']));
    }

    public function test_spaces_around_the_address_and_the_name_are_dropped_and_never_those_of_the_password(): void
    {
        $this->create("  someone@example.test\t", '  Someone ', ' spaces belong to it ')->assertSuccessful()->run();

        $admin = User::query()->sole();
        $this->assertSame([self::EMAIL, 'Someone'], [$admin->email, $admin->name]);
        $this->assertTrue(Hash::check(' spaces belong to it ', $admin->password));
    }

    /**
     * @param  list<string>  $answers
     */
    #[DataProvider('answersThatFail')]
    public function test_a_refusal_says_why_fails_and_creates_nothing(array $answers, string $reason): void
    {
        $this->create(...$answers)->expectsOutputToContain($reason)->doesntExpectOutputToContain('Administrator created')->assertFailed()->run();

        $this->assertSame(0, User::query()->count());
    }

    /**
     * @return array<string, array{list<string>, string}>
     */
    public static function answersThatFail(): array
    {
        return [
            'an address refused by the rules' => [['nobody'], 'email address'],
            'a password refused by the rules' => [[self::EMAIL, 'Someone', 'changeme'], 'at least 12 characters'],
            'two passwords that differ' => [[self::EMAIL, 'Someone', self::PASSWORD, self::PASSWORD.' '], 'not the same'],
        ];
    }

    public function test_it_asks_nothing_when_there_is_an_administrator_already(): void
    {
        (new AdminAccountService)->create(self::EMAIL, 'Someone', self::PASSWORD);

        $command = $this->artisan('admin:create');
        $this->assertInstanceOf(PendingCommand::class, $command);
        $command->expectsOutputToContain('already has an administrator')->assertFailed()->run();

        $this->assertSame(1, User::query()->count());
    }

    public function test_it_refuses_to_run_without_anyone_to_answer(): void
    {
        $command = $this->artisan('admin:create', ['--no-interaction' => true]);
        $this->assertInstanceOf(PendingCommand::class, $command);
        $command->expectsOutputToContain('asks for a password')->assertFailed()->run();

        $this->assertSame(0, User::query()->count());
    }

    public function test_it_takes_no_password_from_the_command_line(): void
    {
        // An argument stays in the history of the shell, and any process of the machine can read it.
        $definition = $this->app->make(Kernel::class)->all()['admin:create']->getDefinition();

        $this->assertSame([], array_keys($definition->getArguments()));
        $this->assertSame([], array_filter(array_keys($definition->getOptions()), fn (string $name): bool => str_contains($name, 'pass')));
    }

    public function test_a_database_that_fails_is_said_without_what_was_being_written(): void
    {
        $this->spyOnLogs();
        $this->mock(AdminAccountService::class)->shouldReceive('exists')->andThrow(
            new QueryException('pgsql', 'insert into "users" ("email") values (?)', [self::EMAIL], new \PDOException('connection refused', 8006)),
        );

        $command = $this->artisan('admin:create');
        $this->assertInstanceOf(PendingCommand::class, $command);
        $command->expectsOutputToContain('The database could not be used')->doesntExpectOutputToContain(self::EMAIL)->assertFailed()->run();

        $this->assertLogged('error', 'Administrator account not created — database failure', ['step' => 'database', 'sqlstate' => 8006]);
        $this->logSpy()->shouldNotHaveReceived('error', fn (string $message, array $context = []): bool => isset($context['exception']));
    }

    public function test_answers_that_stop_are_a_failure_and_not_a_crash(): void
    {
        // The same end as test_input_that_stops_halfway_creates_nothing, whose process no coverage sees.
        $this->mock(AdminAccountService::class)->shouldReceive('exists')->andThrow(new MissingInputException('Aborted.'));

        $command = $this->artisan('admin:create');
        $this->assertInstanceOf(PendingCommand::class, $command);
        $command->expectsOutputToContain('Aborted. Nothing was created.')->assertExitCode(1)->run();
    }

    public function test_seeding_the_database_creates_no_account(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(0, User::query()->count());
    }

    /**
     * The defect itself: with a cached configuration Laravel no longer reads `.env`, and the former
     * seeder fell back on credentials written in the code. Here the real command runs as it does on a
     * server — its own process, a cached configuration, a terminal — and what was typed is what opens.
     */
    public function test_with_a_cached_configuration_and_a_real_terminal_the_account_is_the_one_typed(): void
    {
        // Not in /tmp: a cached configuration holds every secret of the .env it was made from.
        $cache = tempnam(storage_path('framework/testing'), 'admin-create-');
        $this->assertIsString($cache);
        $environment = ['APP_CONFIG_CACHE' => $cache.'.php', 'DB_DATABASE' => $this->databaseOfTheTests(), 'ADMIN_EMAIL' => 'from-the-environment@example.test', 'ADMIN_PASSWORD' => 'from the environment'];
        $committed = DB::connectUsing('committed', [...config('database.connections.pgsql'), 'database' => $this->databaseOfTheTests()]);

        try {
            (new Process([PHP_BINARY, 'artisan', 'config:cache'], base_path(), $environment))->mustRun();
            $this->assertFileExists($cache.'.php');

            [$status, $screen] = $this->typeInATerminal($environment, [self::PROCESS_EMAIL, 'Someone', self::SPACED_PASSWORD, self::SPACED_PASSWORD]);

            $this->assertSame(0, $status, $screen);
            $this->assertStringContainsString(self::PROCESS_EMAIL, $screen, 'The terminal echoes nothing: the check below would prove nothing.');
            $this->assertStringNotContainsString(self::SPACED_PASSWORD, $screen);
            $this->assertSame([self::PROCESS_EMAIL], $committed->table('users')->pluck('email')->all());
            $this->assertTrue(Hash::check(self::SPACED_PASSWORD, (string) $committed->table('users')->value('password')));
        } finally {
            // The process committed: the transaction of this test does not undo it.
            $ids = $committed->table('users')->where('email', self::PROCESS_EMAIL)->pluck('id');
            $committed->table('model_has_roles')->whereIn('model_id', $ids)->delete();
            $committed->table('users')->whereIn('id', $ids)->delete();
            $committed->table('roles')->where('name', 'admin')->delete();
            $committed->table('cache')->delete();
            DB::purge('committed');
            array_map(unlink(...), array_filter([$cache, $cache.'.php'], is_file(...)));
        }
    }

    public function test_a_terminal_that_cannot_hide_what_is_typed_is_refused_before_anything_is(): void
    {
        // Symfony hides the answer with stty, found on PATH. Without it, Laravel's secret() would go on and
        // show the password.
        $environment = ['DB_DATABASE' => $this->databaseOfTheTests(), 'PATH' => '/nowhere'];

        [$status, $screen] = $this->typeInATerminal($environment, [self::PROCESS_EMAIL, 'Someone']);

        $this->assertSame(1, $status, $screen);
        $this->assertStringContainsString('Unable to hide the response. Nothing was created.', $screen);
    }

    public function test_input_that_stops_halfway_creates_nothing(): void
    {
        $process = new Process([PHP_BINARY, 'artisan', 'admin:create'], base_path(), ['DB_DATABASE' => $this->databaseOfTheTests()], self::PROCESS_EMAIL."\nSomeone\n", 30);
        $process->run();

        $this->assertSame(1, $process->getExitCode(), $process->getOutput().$process->getErrorOutput());
        $this->assertStringContainsString('Nothing was created', $process->getOutput().$process->getErrorOutput());
    }

    /** The one database these processes may write to, checked rather than assumed. */
    private function databaseOfTheTests(): string
    {
        $name = DB::connection()->getDatabaseName();
        $this->assertSame('cardascia_it_test', $name);

        return $name;
    }

    /**
     * @param  array<string, string>  $environment
     * @param  list<string>  $answers
     * @return array{int|null, string} the exit code, and everything the screen showed
     */
    private function typeInATerminal(array $environment, array $answers): array
    {
        $keyboard = new InputStream;
        $process = new Process([PHP_BINARY, 'artisan', 'admin:create'], base_path(), $environment, $keyboard, 30);
        $process->setPty(true);
        $screen = '';
        $asked = 0;
        $process->start(function (string $type, string $shown) use (&$screen, &$asked, $answers, $keyboard): void {
            $screen .= $shown;
            // Each answer waits for its question, as a person does: typed ahead, a password would be
            // echoed before the command has had time to hide it.
            while ($asked < count($answers) && substr_count($screen, "\n > ") > $asked) {
                usleep(100_000);
                $keyboard->write($answers[$asked++]."\n");
            }
        });
        $status = $process->wait();
        $keyboard->close();

        return [$status, $screen];
    }
}
