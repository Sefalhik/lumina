<?php

declare(strict_types=1);

namespace Tests\Unit\Services\Content;

use App\Services\Content\SeedFile;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Tests\Concerns\UsesTemporaryDirectory;

/**
 * SeedFile writes PHP that a deployment executes: what goes in comes back identical, or is refused.
 * Nothing here needs Laravel: the path is handed to it.
 */
class SeedFileTest extends TestCase
{
    use UsesTemporaryDirectory;

    private function file(): SeedFile
    {
        return new SeedFile($this->temporaryDirectory().'/example.php', 'An example', 'cms:export-seed', 'docs/homepage-content.md');
    }

    /** @return array<string, array{array<array-key, mixed>}> */
    public static function contents(): array
    {
        return [
            'nothing' => [[]],
            'text by key' => [['fr' => 'Bonjour', 'en' => 'Hello']],
            'a list of records, with nulls and empty sets' => [[
                ['slug' => 'b', 'ended_at' => null, 'prose' => ['fr' => 'Deux']],
                ['slug' => 'a', 'ended_at' => '2024-04-30', 'prose' => []],
            ]],
            'quotes, backslashes and lines' => [['fr' => "L'apostrophe, \\ seul, \\' ensemble, \"doubles\"\net \$une {\$ligne} ?> <?php"]],
            'a backslash last' => [['fr' => 'C:\\']],
            'a key that tries to get out' => [["fr'] , 'x" => 'a', '\\' => 'b']],
            'an empty text' => [['fr' => '']],
        ];
    }

    /** @param array<array-key, mixed> $data */
    #[DataProvider('contents')]
    public function test_what_is_written_is_read_back_identical(array $data): void
    {
        $this->file()->write($data);

        $this->assertSame($data, $this->file()->read());
    }

    public function test_the_file_says_where_it_comes_from(): void
    {
        $this->file()->write(['fr' => 'Bonjour']);

        $this->assertStringContainsString(' * An example, every locale, ready to seed.', (string) file_get_contents($this->file()->path));
        $this->assertStringContainsString('`php artisan cms:export-seed`', (string) file_get_contents($this->file()->path));
        $this->assertStringContainsString('@see docs/homepage-content.md', (string) file_get_contents($this->file()->path));
    }

    public function test_a_list_is_written_without_its_numbers(): void
    {
        // A position added on top would otherwise renumber every one below it in the diff.
        $this->file()->write([['slug' => 'b'], ['slug' => 'a']]);

        $this->assertStringNotContainsString("'0' =>", (string) file_get_contents($this->file()->path));
    }

    public function test_a_value_that_is_not_text_is_refused_and_nothing_is_written(): void
    {
        try {
            $this->file()->write(['count' => 3]);
            $this->fail('A number was accepted.');
        } catch (RuntimeException $refusal) {
            $this->assertStringContainsString('not int', $refusal->getMessage());
        }

        $this->assertFileDoesNotExist($this->file()->path);
    }

    public function test_a_missing_file_is_an_error_not_an_empty_content(): void
    {
        $this->expectExceptionMessageIsOrContains('Seed data missing');

        $this->file()->read();
    }

    public function test_a_file_that_returns_something_else_is_refused(): void
    {
        file_put_contents($this->file()->path, "<?php return 'text';");

        $this->expectExceptionMessageIsOrContains('not an array');

        $this->file()->read();
    }
}
