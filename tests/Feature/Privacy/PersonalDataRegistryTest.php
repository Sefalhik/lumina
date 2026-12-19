<?php

declare(strict_types=1);

namespace Tests\Feature\Privacy;

use App\Services\LegalNoticeService;
use PhpToken;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Finder\Finder;
use Tests\TestCase;

/**
 * The legal page lists what the site keeps about a visitor, and a list written once drifts: the next
 * preference, the next logged address, and it lies (LUMN-123). What can be read in the code is compared here;
 * what only a browser shows — the cookies, the keys really written — in tests/e2e/legal.spec.js.
 */
class PersonalDataRegistryTest extends TestCase
{
    /** The calls that read a visitor's address, each one declared on the page under `security_logs`. */
    private const array ADDRESS_READ_IN = ['app/Http/Controllers/Auth/LoginController.php'];

    public function test_the_page_declares_exactly_what_the_scripts_store(): void
    {
        $stored = $this->keysStoredBy($this->scripts());

        $this->assertSame($this->declared(), $stored, 'The browser storage and the legal page disagree: declare the key in LegalNoticeService::STORED, with its purpose in lang/fr/legal.php.');
    }

    /** A key is stored through storeQuietly(): the only place a script may write, so the only one to read. */
    public function test_nothing_is_stored_past_the_one_function_that_is_read_here(): void
    {
        $offending = [];

        foreach ([...$this->scripts(), ...$this->templates()] as $path => $code) {
            if ($path !== 'resources/js/utils/storage.js' && $this->storesOnItsOwn($code)) {
                $offending[] = $path;
            }
        }

        $this->assertSame([], $offending, 'These write in the browser without storeQuietly(), where the legal page cannot follow.');
    }

    public function test_a_key_is_read_whether_named_or_written_out(): void
    {
        $this->assertSame(['one', 'two'], $this->keysStoredBy([
            'a.js' => "export const A_KEY = 'one';\nstoreQuietly(storage, A_KEY, id);",
            'b.js' => "storeQuietly(() => window.localStorage, 'two', code);",
        ]));
    }

    public function test_the_address_of_a_visitor_is_read_where_the_page_says_and_nowhere_else(): void
    {
        $found = [];

        foreach (Finder::create()->files()->name('*.php')->in([base_path('app'), base_path('routes')]) as $file) {
            if ($this->readsAnAddress($file->getContents())) {
                $found[] = str_replace(base_path().'/', '', $file->getPathname());
            }
        }

        $this->assertSame(self::ADDRESS_READ_IN, $found, 'A new use of the visitor\'s address: declare it in lang/fr/legal.php, then here.');
    }

    /** @return array<string, array{string, bool}> */
    public static function scriptsThatStore(): array
    {
        return [
            'the method' => ["localStorage.setItem('a', b);", true],
            'the method of a storage kept aside' => ["store.setItem ('a', b);", true],
            'a property' => ['sessionStorage.visits = 1;', true],
            'an index' => ["localStorage['visits'] = 1;", true],
            'a cookie' => ["document.cookie = 'a=b';", true],
            'a database' => ["indexedDB.open('a');", true],
            'the function this test reads' => ["storeQuietly(storage, 'a', b);", false],
            'reading' => ["localStorage.getItem('a'); document.cookie.split(';');", false],
            'comparing' => ["if (localStorage.a === 'b') {}", false],
        ];
    }

    #[DataProvider('scriptsThatStore')]
    public function test_a_script_that_stores_on_its_own_is_seen(string $code, bool $seen): void
    {
        $this->assertSame($seen, $this->storesOnItsOwn($code));
    }

    /** @return array<string, array{string, bool}> */
    public static function codeThatReadsAnAddress(): array
    {
        return [
            'the request' => ['$a = $request->ip();', true],
            'the facade' => ['$a = Request::ip();', true],
            'every address of the chain' => ['$a = $request->ips();', true],
            'Symfony' => ['$a = $request->getClientIp();', true],
            'the server variable' => ['$a = $request->server("REMOTE_ADDR");', true],
            'a comment' => ['// $request->ip() and REMOTE_ADDR are read elsewhere', false],
            'a word that ends like it' => ['$a = $this->ship(); $b = $c->zip();', false],
        ];
    }

    #[DataProvider('codeThatReadsAnAddress')]
    public function test_code_that_reads_an_address_is_seen(string $code, bool $seen): void
    {
        $this->assertSame($seen, $this->readsAnAddress("<?php\n{$code}"));
    }

    private function storesOnItsOwn(string $code): bool
    {
        return preg_match('/\.setItem\s*\(|document\.cookie\s*=[^=]|indexedDB|(?:local|session)Storage(?:\.\w+|\[[^\]]+\])\s*=[^=]/', $code) === 1;
    }

    /** Read without its comments: several explain where the address comes from. */
    private function readsAnAddress(string $php): bool
    {
        $code = implode('', array_map(
            fn (PhpToken $token): string => $token->is([T_COMMENT, T_DOC_COMMENT]) ? '' : $token->text,
            PhpToken::tokenize($php),
        ));

        return preg_match('/(?:->|::)ips?\(\)|REMOTE_ADDR|getClientIps?\(/', $code) === 1;
    }

    /** @return list<string> */
    private function declared(): array
    {
        $names = array_keys(LegalNoticeService::STORED);
        sort($names);

        return $names;
    }

    /**
     * @param  array<string, string>  $scripts
     * @return list<string>
     */
    private function keysStoredBy(array $scripts): array
    {
        $code = implode("\n", $scripts);
        preg_match_all("/^export const (\w*STORAGE_KEY|\w+_KEY) = '([^']+)';/m", $code, $constants);
        $named = array_combine($constants[1], $constants[2]);

        preg_match_all("/(?<!function )storeQuietly\(\s*(?:\(\) => [\w.]+|\w+),\s*(?:'([^']+)'|(\w+)),/", $code, $calls, PREG_SET_ORDER);
        $this->assertSame(
            substr_count($code, 'storeQuietly(') - substr_count($code, 'function storeQuietly('),
            count($calls),
            'A call to storeQuietly() is written in a form this test cannot read.',
        );

        $keys = [];
        foreach ($calls as $call) {
            $keys[] = $call[1] !== '' ? $call[1] : ($named[$call[2]] ?? $this->fail("storeQuietly() is given a key this test cannot find: {$call[2]}"));
        }
        $keys = array_unique($keys);
        sort($keys);

        return $keys;
    }

    /** @return array<string, string> */
    private function scripts(): array
    {
        return $this->contents(Finder::create()->files()->name(['*.js', '*.vue'])->exclude('__tests__')->in(resource_path('js')));
    }

    /** @return array<string, string> */
    private function templates(): array
    {
        return $this->contents(Finder::create()->files()->name('*.blade.php')->in(resource_path('views')));
    }

    /** @return array<string, string> */
    private function contents(Finder $files): array
    {
        $contents = [];
        foreach ($files as $file) {
            $contents[str_replace(base_path().'/', '', $file->getPathname())] = $file->getContents();
        }
        $this->assertNotEmpty($contents);

        return $contents;
    }
}
