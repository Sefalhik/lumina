<?php

declare(strict_types=1);

namespace Tests\Unit\Documentation;

use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tests\Support\Documentation\SecretSources;

/**
 * Finding a secret where it is born, on fixed input: what is found, what is left alone, and what is refused because it
 * cannot be read — a secret passed over in silence is the one nobody replaces (LUMN-169).
 */
class SecretSourcesTest extends TestCase
{
    /** @return array<string, array{string, array<string, string>}> */
    public static function envFiles(): array
    {
        return [
            'an empty file' => ['', []],
            'a value, and none' => ["APP_NAME=Lumina\nAPP_KEY=", ['APP_NAME' => 'Lumina', 'APP_KEY' => '']],
            'quotes and spaces around it' => ["A=\"one two\"\nB='x' \nC= y", ['A' => 'one two', 'B' => 'x', 'C' => 'y']],
            'an equals sign in it' => ['APP_KEY=base64:ab==', ['APP_KEY' => 'base64:ab==']],
            'comments and blank lines' => ["# APP_KEY=no\n\n  # indented\n \t\nA=1\n", ['A' => '1']],
            'the line endings of Windows' => ["A=1\r\nB=2\r\n", ['A' => '1', 'B' => '2']],
            'the same name twice, the last one wins' => ["A=1\nA=2", ['A' => '2']],
        ];
    }

    /** @param array<string, string> $variables */
    #[DataProvider('envFiles')]
    public function test_the_variables_of_an_env_file_are_read_with_their_values(string $file, array $variables): void
    {
        $this->assertSame($variables, new SecretSources()->variables($file));
    }

    /** @return array<string, array{string}> */
    public static function unreadableEnvLines(): array
    {
        return [
            'spaces around the equals sign' => ['DB_PASSWORD = x'],
            'exported' => ['export DB_PASSWORD=x'],
            'indented' => ['  DB_PASSWORD=x'],
            'in small letters' => ['db_password=x'],
            'no equals sign' => ['DB_PASSWORD'],
            'a value over two lines' => ["A=\"one\ntwo\""],
        ];
    }

    #[DataProvider('unreadableEnvLines')]
    public function test_a_line_that_cannot_be_read_is_refused(string $line): void
    {
        $this->expectExceptionObject(new InvalidArgumentException('Not a variable this check can read'));

        new SecretSources()->variables("APP_NAME=Lumina\n{$line}\nAPP_ENV=local");
    }

    /** @return array<string, array{string, bool}> */
    public static function variableNames(): array
    {
        return [
            'APP_KEY' => ['APP_KEY', true],
            'DB_PASSWORD' => ['DB_PASSWORD', true],
            'a password written short' => ['DB_PASS', true],
            'a passphrase' => ['KEYSTORE_PASSPHRASE', true],
            'CLIENT_SECRET' => ['CLIENT_SECRET', true],
            'API_TOKEN' => ['API_TOKEN', true],
            'a key named in the middle' => ['AWS_ACCESS_KEY_ID', true],
            'an address that holds a password' => ['SENTRY_DSN', true],
            'the address of a database' => ['DATABASE_URL', true],
            'credentials' => ['GOOGLE_CREDENTIALS', true],
            'an address that is a key by itself' => ['SLACK_WEBHOOK', true],
            'the address of the site' => ['APP_URL', false],
            'a user' => ['DB_USERNAME', false],
            'a word that ends like a key' => ['MONKEY', false],
            'a word that starts like one' => ['KEYBOARD', false],
        ];
    }

    #[DataProvider('variableNames')]
    public function test_a_variable_that_opens_something_is_told_by_its_name(string $name, bool $opens): void
    {
        $this->assertSame($opens ? [$name => 'x'] : [], new SecretSources()->credentials("APP_NAME=Lumina\n{$name}=x"));
    }

    /** @return array<string, array{string, list<string>}> */
    public static function workflows(): array
    {
        return [
            'an empty workflow' => ['', []],
            'none' => ['run: echo ${{ vars.SITE_URL }}', []],
            'one, with and without spaces' => ['a: ${{ secrets.ONE }} b: ${{secrets.TWO}}', ['ONE', 'TWO']],
            'the same, twice' => ["a: \${{ secrets.ONE }}\nb: \${{ secrets.ONE }}", ['ONE']],
            'inside an expression' => ["if: \${{ secrets.ONE != '' && secrets.TWO }}", ['ONE', 'TWO']],
            'between brackets' => ['a: ${{ secrets[\'ONE\'] }} b: ${{ secrets[ "TWO" ] }}', ['ONE', 'TWO']],
            'in small letters' => ['a: ${{ secrets.one }}', ['one']],
            'the token GitHub makes for the run' => ['a: ${{ secrets.GITHUB_TOKEN }} b: ${{ secrets.ONE }}', ['ONE']],
            'a comment that speaks of secrets' => ["  # two missing secrets\na: \${{ secrets.ONE }}", ['ONE']],
            'a name that holds the word' => ["my-secrets: 1\nsecrets-file: 2\nnosecrets.A: 3\na.secrets.B: 4", []],
        ];
    }

    /** @param list<string> $secrets */
    #[DataProvider('workflows')]
    public function test_the_secrets_a_workflow_asks_for_are_named(string $workflow, array $secrets): void
    {
        $this->assertSame($secrets, new SecretSources()->inWorkflow($workflow));
    }

    /** @return array<string, array{string}> */
    public static function secretsWithoutAName(): array
    {
        return [
            'all of them, handed to another workflow' => ['secrets: inherit'],
            'all of them, in one value' => ['a: ${{ toJSON(secrets) }}'],
            'a name computed' => ['a: ${{ secrets[matrix.key] }}'],
            'a name of two quotes' => ['a: ${{ secrets[\'ONE"] }}'],
        ];
    }

    #[DataProvider('secretsWithoutAName')]
    public function test_a_workflow_that_uses_a_secret_without_naming_it_is_refused(string $workflow): void
    {
        $this->expectExceptionObject(new InvalidArgumentException('without naming one'));

        new SecretSources()->inWorkflow("b: \${{ secrets.ONE }}\n{$workflow}");
    }

    /** @return array<string, array{string, list<string>}> */
    public static function documents(): array
    {
        return [
            'an empty document' => ['', []],
            'a key, its options in any order' => ["ssh-keygen -t ed25519 -f ~/.ssh/one -N \"\"\nssh-keygen -N \"\" -f ~/.ssh/two -t rsa", ['one', 'two']],
            'elsewhere than at home, or between quotes' => ["ssh-keygen -t rsa -f /srv/keys/one\nssh-keygen -t rsa -f \"\$HOME/.ssh/two\"", ['one', 'two']],
            'over two lines' => ["ssh-keygen -t ed25519 \\\n    -f ~/.ssh/one", ['one']],
            'the same key, told twice' => ["ssh-keygen -t rsa -f ~/.ssh/one\n`ssh-keygen -t rsa -f ~/.ssh/one`", ['one']],
            'a fingerprint read, not a key made' => ['ssh-keygen -lf ~/.ssh/authorized_keys', []],
        ];
    }

    /** @param list<string> $keys */
    #[DataProvider('documents')]
    public function test_the_keys_a_document_has_made_are_named_after_their_file(string $document, array $keys): void
    {
        $this->assertSame($keys, new SecretSources()->keysMadeIn($document));
    }

    /** @return array<string, array{string}> */
    public static function keysWithoutAFile(): array
    {
        return [
            'no file at all' => ['ssh-keygen -t ed25519 -N ""'],
            'the file of the next command' => ["ssh-keygen -t ed25519\nssh-add -f ~/.ssh/one"],
        ];
    }

    #[DataProvider('keysWithoutAFile')]
    public function test_a_key_made_without_naming_its_file_is_refused(string $document): void
    {
        $this->expectExceptionObject(new InvalidArgumentException('without naming its file'));

        new SecretSources()->keysMadeIn($document);
    }
}
