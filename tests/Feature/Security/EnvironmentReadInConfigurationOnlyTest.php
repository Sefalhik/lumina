<?php

declare(strict_types=1);

namespace Tests\Feature\Security;

use PhpToken;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Finder\Finder;
use Tests\TestCase;

/**
 * Once `config:cache` has run — on every release — Laravel no longer loads `.env`, and `env()` answers its
 * default without a word. A seeder that read it would have made the administrator of production with the
 * credentials written beside it, in a public repository (LUMN-168). So it is read in `config/` alone.
 *
 * The readers are proven on fixed code first: the repository only ever shows them the accepted form.
 */
class EnvironmentReadInConfigurationOnlyTest extends TestCase
{
    /** Every directory whose PHP runs on a server, `config/` apart. */
    private const array DIRECTORIES = ['app', 'bootstrap', 'database', 'lang', 'public', 'resources', 'routes'];

    /**
     * Octane's own file, published as it is: it starts the development server, reads where the server put
     * the application, and runs before there is any configuration. Production does not start it.
     */
    private const array BEFORE_THE_CONFIGURATION = ['public/frankenphp-worker.php'];

    public function test_nothing_outside_the_configuration_reads_the_environment(): void
    {
        $files = Finder::create()->files()->name('*.php')->exclude('cache')->in(array_map(base_path(...), self::DIRECTORIES));
        $found = [];

        foreach ($files as $file) {
            $path = str_replace(base_path().'/', '', $file->getPathname());
            if (in_array($path, self::BEFORE_THE_CONFIGURATION, true)) {
                continue;
            }
            foreach ($this->readsIn($file->getContents(), str_ends_with($file->getFilename(), '.blade.php')) as $line) {
                $found[] = $path.':'.$line;
            }
        }

        $this->assertGreaterThan(100, iterator_count($files), 'Too few files were read for this test to prove anything.');
        $this->assertSame([], $found, "These read the environment, which is empty once the configuration is cached.\n  → Give the value a key in config/, and read it with config().");
    }

    #[DataProvider('codeThatReadsTheEnvironment')]
    public function test_a_read_is_seen_however_it_is_written(string $code): void
    {
        $this->assertSame([2], $this->readsIn("<?php\n{$code}", false));
    }

    /**
     * @return array<string, array{string}>
     */
    public static function codeThatReadsTheEnvironment(): array
    {
        return [
            'the helper' => ['$a = env("ADMIN_PASSWORD", "changeme");'],
            'the helper inside another call' => ['Hash::make(env("ADMIN_PASSWORD"));'],
            'the helper, from the root namespace' => ['$a = \env("A");'],
            'the helper with a space' => ['$a = env ("A");'],
            'the helper in capitals, which PHP accepts' => ['$a = ENV("A");'],
            'the helper passed as a function' => ['$a = array_map(env(...), $names);'],
            'PHP itself' => ['$a = getenv("A");'],
            'PHP itself, from the root namespace' => ['$a = \getenv("A");'],
            'the class behind the helper' => ['$a = Env::get("A");'],
            'the class behind the helper, whole' => ['$a = \Illuminate\Support\Env::get("A");'],
            'the superglobal' => ['$a = $_ENV["A"];'],
        ];
    }

    #[DataProvider('codeThatDoesNot')]
    public function test_what_only_looks_like_a_read_is_let_through(string $code): void
    {
        $this->assertSame([], $this->readsIn("<?php\n{$code}", false));
    }

    /**
     * @return array<string, array{string}>
     */
    public static function codeThatDoesNot(): array
    {
        return [
            'a comment' => ['// env("A") answers null here'],
            'a text' => ['$a = \'env("A")\';'],
            'a method of that name' => ['$a = $app->env("A");'],
            'a nullsafe method of that name' => ['$a = $app?->env("A");'],
            'a static method of that name' => ['$a = Site::env("A");'],
            'a method being declared' => ['class A { function env() {} }'],
            'a property' => ['$a = $app->env;'],
            'another function' => ['$a = my_env("A");'],
            'another class of that name' => ['$a = Env::make("A");'],
            'the configuration' => ['$a = config("app.env");'],
        ];
    }

    #[DataProvider('templates')]
    public function test_a_template_is_read_too(string $template, int $reads): void
    {
        $this->assertCount($reads, $this->readsIn($template, true));
    }

    /**
     * @return array<string, array{string, int}>
     */
    public static function templates(): array
    {
        return [
            'in an echo' => ['<p>{{ env("APP_NAME") }}</p>', 1],
            'in a directive' => ["<p>\n@if(env('A'))\n</p>", 1],
            'twice' => ["{{ env('A') }}\n{{ getenv('B') }}", 2],
            'through the configuration' => ["{{ config('app.env') }} {{ \$app->env('A') }}", 0],
            'in a word that ends like it' => ["{{ my_env('A') }}", 0],
        ];
    }

    /**
     * The lines of a file that read the environment.
     *
     * @return list<int>
     */
    private function readsIn(string $code, bool $template): array
    {
        if ($template) {
            // To PHP a template is text: its tokens say nothing. Read line by line instead.
            return array_keys(array_filter(
                array_combine(range(1, substr_count($code, "\n") + 1), explode("\n", $code)),
                fn (string $line): bool => preg_match('/(?<![\w>:$])(?:env|getenv)\s*\(|\bEnv::get\b|\$_ENV\b/', $line) === 1,
            ));
        }

        $tokens = array_values(array_filter(PhpToken::tokenize($code), fn (PhpToken $token): bool => ! $token->isIgnorable()));
        $lines = [];

        foreach ($tokens as $index => $token) {
            $next = $tokens[$index + 1]->text ?? '';
            $called = $next === '(' && ! ($tokens[$index - 1] ?? null)?->is([T_OBJECT_OPERATOR, T_NULLSAFE_OBJECT_OPERATOR, T_DOUBLE_COLON, T_FUNCTION]);
            $name = $token->is([T_STRING, T_NAME_FULLY_QUALIFIED, T_NAME_QUALIFIED]) ? strtolower(ltrim($token->text, '\\')) : '';

            if (
                ($called && in_array($name, ['env', 'getenv'], true))
                || ($next === '::' && in_array($name, ['env', 'illuminate\support\env'], true) && ($tokens[$index + 2]->text ?? '') === 'get')
                || ($token->is(T_VARIABLE) && $token->text === '$_ENV')
            ) {
                $lines[] = $token->line;
            }
        }

        return $lines;
    }
}
