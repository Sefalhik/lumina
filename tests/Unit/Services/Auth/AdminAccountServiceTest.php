<?php

declare(strict_types=1);

namespace Tests\Unit\Services\Auth;

use App\Models\User;
use App\Services\Auth\AdminAccountRefused;
use App\Services\Auth\AdminAccountService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\Concerns\AssertsLogs;
use Tests\TestCase;

/**
 * The administrator is created from what a person typed, or not at all (LUMN-168).
 */
class AdminAccountServiceTest extends TestCase
{
    use AssertsLogs, RefreshDatabase;

    private const string EMAIL = 'someone@example.test';

    private const string PASSWORD = 'a long enough password';

    private AdminAccountService $accounts;

    protected function setUp(): void
    {
        parent::setUp();
        $this->accounts = new AdminAccountService;
    }

    public function test_the_account_is_the_one_asked_for_and_an_administrator(): void
    {
        $user = $this->accounts->create(self::EMAIL, 'Someone Élse', self::PASSWORD)->refresh();

        $this->assertSame([self::EMAIL, 'Someone Élse'], [$user->email, $user->name]);
        $this->assertTrue(Hash::check(self::PASSWORD, $user->password));
        $this->assertTrue($user->hasRole('admin'));
        $this->assertNotNull($user->email_verified_at);
        // The second factor is enrolled by its owner, at the first login.
        $this->assertNull($user->two_factor_confirmed_at);
        $this->assertSame(1, User::query()->count());
    }

    public function test_the_role_that_already_exists_is_used_and_not_made_twice(): void
    {
        Role::create(['name' => 'admin', 'guard_name' => 'web']);

        $this->assertTrue($this->accounts->create(self::EMAIL, 'Someone', self::PASSWORD)->hasRole('admin'));
        $this->assertSame(1, Role::query()->count());
    }

    /**
     * @param  array{0: string, 1: string, 2: string}  $answers
     */
    #[DataProvider('answersAccepted')]
    public function test_an_answer_at_the_edge_of_the_rules_is_accepted(array $answers): void
    {
        $user = $this->accounts->create(...$answers);

        // What was typed is what opens the door: nothing trimmed, nothing cut.
        $this->assertTrue(Hash::check($answers[2], $user->password));
        $this->assertFalse(Hash::check(substr($answers[2], 0, -1), $user->password));
    }

    /**
     * @return array<string, array{array{0: string, 1: string, 2: string}}>
     */
    public static function answersAccepted(): array
    {
        return [
            'twelve characters' => [[self::EMAIL, 'Someone', str_repeat('a', 12)]],
            'twelve accented characters, which are twenty-four bytes' => [[self::EMAIL, 'Someone', str_repeat('é', 12)]],
            'seventy-two bytes, all bcrypt reads' => [[self::EMAIL, 'Someone', str_repeat('a', 71).'b']],
            'spaces around the password, which belong to it' => [[self::EMAIL, 'Someone', '  ten letters ']],
            'a name of 255 characters' => [[self::EMAIL, str_repeat('é', 255), self::PASSWORD]],
        ];
    }

    /**
     * @param  array{0: string, 1: string, 2: string}  $answers
     */
    #[DataProvider('answersRefused')]
    public function test_an_answer_outside_the_rules_is_refused_with_its_reason(array $answers, string $reason): void
    {
        try {
            $this->accounts->create(...$answers);
            $this->fail('The account was created.');
        } catch (AdminAccountRefused $e) {
            $this->assertStringContainsString($reason, $e->getMessage());
        }

        $this->assertSame(0, User::query()->count());
        $this->assertSame(0, Role::query()->count());
    }

    /**
     * @return array<string, array{array{0: string, 1: string, 2: string}, string}>
     */
    public static function answersRefused(): array
    {
        return [
            'no email' => [['', 'Someone', self::PASSWORD], 'email address'],
            'an email that is not one' => [['someone', 'Someone', self::PASSWORD], 'email address'],
            'an email with a space' => [['some one@example.test', 'Someone', self::PASSWORD], 'email address'],
            'an email longer than its column, though well formed' => [[str_repeat('a', 250).'@example.test', 'Someone', self::PASSWORD], 'email address'],
            'no name' => [[self::EMAIL, '', self::PASSWORD], 'name'],
            'a name of spaces' => [[self::EMAIL, "  \t", self::PASSWORD], 'name'],
            'a name of 256 characters' => [[self::EMAIL, str_repeat('a', 256), self::PASSWORD], 'name'],
            'a name that is not text' => [[self::EMAIL, "Some\xFFone", self::PASSWORD], 'name'],
            'no password' => [[self::EMAIL, 'Someone', ''], 'at least 12 characters'],
            'the password that used to be the default' => [[self::EMAIL, 'Someone', 'changeme'], 'at least 12 characters'],
            'eleven characters' => [[self::EMAIL, 'Someone', str_repeat('a', 11)], 'at least 12 characters'],
            'eleven accented characters, which are twenty-two bytes' => [[self::EMAIL, 'Someone', str_repeat('é', 11)], 'at least 12 characters'],
            'seventy-three bytes, of which bcrypt ignores the last' => [[self::EMAIL, 'Someone', str_repeat('a', 73)], 'at most 72 bytes'],
            'thirty-seven accented characters, which are seventy-four bytes' => [[self::EMAIL, 'Someone', str_repeat('é', 37)], 'at most 72 bytes'],
            'a null byte, at which some hashes stop' => [[self::EMAIL, 'Someone', "long enough\0password"], 'control character'],
            'an escape character, from an arrow key' => [[self::EMAIL, 'Someone', "long enough\x1B[Dpassword"], 'control character'],
            'a password that is not text' => [[self::EMAIL, 'Someone', "long enough \xFF password"], 'control character'],
        ];
    }

    public function test_a_second_administrator_is_refused_and_the_first_left_as_it_was(): void
    {
        $first = $this->accounts->create(self::EMAIL, 'Someone', self::PASSWORD);
        $before = DB::table('users')->get()->all();

        try {
            $this->accounts->create('other@example.test', 'Other', self::PASSWORD);
            $this->fail('A second administrator was created.');
        } catch (AdminAccountRefused $e) {
            $this->assertStringContainsString('already has an administrator', $e->getMessage());
        }

        $this->assertEquals($before, DB::table('users')->get()->all());
        $this->assertTrue($first->refresh()->hasRole('admin'));
    }

    #[DataProvider('spellingsOfATakenAddress')]
    public function test_an_address_already_taken_is_refused_and_its_owner_is_not_promoted(string $taken): void
    {
        $member = User::factory()->create(['email' => $taken]);

        try {
            $this->accounts->create(self::EMAIL, 'Someone', self::PASSWORD);
            $this->fail('The address was used twice.');
        } catch (AdminAccountRefused $e) {
            $this->assertStringContainsString('already used', $e->getMessage());
            // The message ends up on a screen, or in a ticket.
            $this->assertStringNotContainsString(self::EMAIL, $e->getMessage());
        }

        $this->assertFalse($member->refresh()->hasAnyRole(Role::all()));
        $this->assertSame(1, User::query()->count());
    }

    /**
     * @return array<string, array{string}>
     */
    public static function spellingsOfATakenAddress(): array
    {
        return ['as typed' => [self::EMAIL], 'with capitals' => ['Someone@Example.TEST']];
    }

    public function test_a_user_without_the_role_does_not_count_as_an_administrator(): void
    {
        $this->assertFalse($this->accounts->exists());

        User::factory()->create();
        Role::create(['name' => 'member', 'guard_name' => 'web']);
        User::factory()->create()->assignRole('member');
        $this->assertFalse($this->accounts->exists());

        $this->accounts->create(self::EMAIL, 'Someone', self::PASSWORD);
        $this->assertTrue($this->accounts->exists());
    }

    public function test_nothing_is_left_when_the_role_cannot_be_given(): void
    {
        // The account and its role are two writes: a user without the role would hold the address, and
        // refuse every later attempt.
        DB::listen(function (QueryExecuted $query): void {
            if (str_contains($query->sql, 'insert into "model_has_roles"')) {
                throw new RuntimeException('The database went away.');
            }
        });

        try {
            $this->accounts->create(self::EMAIL, 'Someone', self::PASSWORD);
            $this->fail('The failure went unnoticed.');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('went away', $e->getMessage());
        }

        $this->assertSame(0, User::query()->count());
    }

    public function test_two_attempts_at_the_same_moment_are_taken_one_after_the_other(): void
    {
        // One connection cannot race with itself: what is held here is the lock, and that it comes
        // before the question it protects.
        $queries = [];
        DB::listen(function (QueryExecuted $query) use (&$queries): void {
            $queries[] = $query->sql;
        });

        $this->accounts->create(self::EMAIL, 'Someone', self::PASSWORD);

        $lock = array_find_key($queries, fn (string $sql): bool => str_contains($sql, '"roles"') && str_ends_with($sql, 'for update'));
        $question = array_find_key($queries, fn (string $sql): bool => str_starts_with($sql, 'select exists') && str_contains($sql, '"model_has_roles"'));
        $this->assertNotNull($lock, 'The role is not locked.');
        $this->assertNotNull($question, 'Nothing asks whether there is an administrator.');
        $this->assertLessThan($question, $lock);
    }

    public function test_the_creation_is_logged_without_the_address_the_name_or_the_password(): void
    {
        $this->spyOnLogs();

        $user = $this->accounts->create(self::EMAIL, 'Someone', self::PASSWORD);

        $this->assertLogged('info', 'Administrator account created', ['step' => 'created', 'user_id' => $user->getKey()]);
        $this->logSpy()->shouldNotHaveReceived('info', fn (string $message, array $context = []): bool => str_contains(
            $message.json_encode($context, JSON_THROW_ON_ERROR), self::EMAIL) || str_contains(json_encode($context, JSON_THROW_ON_ERROR), self::PASSWORD));
    }

    /**
     * @param  array{0: string, 1: string, 2: string}  $answers
     */
    #[DataProvider('failuresWithATrace')]
    public function test_the_password_stays_out_of_the_trace_of_an_error(array $answers, bool $databaseFails, string $method): void
    {
        // PHP leaves every argument out of a trace where this setting is on, as it may be here: the test
        // would then pass whatever the code does.
        $setting = ini_set('zend.exception_ignore_args', '0');
        if ($databaseFails) {
            DB::listen(fn () => throw new RuntimeException('The database went away.'));
        }

        try {
            $this->accounts->create(...$answers);
            $this->fail('The failure went unnoticed.');
        } catch (RuntimeException|AdminAccountRefused $e) {
            $calls = array_filter($e->getTrace(), fn (array $call): bool => ($call['class'] ?? '') === AdminAccountService::class && $call['function'] === $method);
            $arguments = array_merge(...array_column($calls, 'args'));
        } finally {
            ini_set('zend.exception_ignore_args', (string) $setting);
        }

        $this->assertContains($answers[0], $arguments, 'The trace holds no argument: the check below would prove nothing.');
        $this->assertNotContains($answers[2], $arguments);
    }

    /**
     * @return array<string, array{array{0: string, 1: string, 2: string}, bool, string}>
     */
    public static function failuresWithATrace(): array
    {
        return [
            'the database, while the account is made' => [[self::EMAIL, 'Someone', self::PASSWORD], true, 'create'],
            'a rule, while the answers are read' => [[self::EMAIL, 'Someone', 'too short'], false, 'check'],
        ];
    }
}
