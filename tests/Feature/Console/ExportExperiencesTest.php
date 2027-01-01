<?php

declare(strict_types=1);

namespace Tests\Feature\Console;

use App\Models\Experience;
use App\Services\Content\SeedFile;
use App\Services\CvService;
use Database\Seeders\ExperienceSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\AssertsLogs;
use Tests\Concerns\UsesTemporaryDatabasePath;
use Tests\TestCase;

/**
 * `cms:export-seed experiences` (LUMN-138): the CV as a deployment will receive it, complete in every
 * locale, or nothing at all. What the homepage's export does is in CmsExportSeedTest, and how a file
 * is written in SeedFileTest.
 */
class ExportExperiencesTest extends TestCase
{
    use AssertsLogs;
    use RefreshDatabase;
    use UsesTemporaryDatabasePath;

    /** @return array<string, string> a text in every locale the site serves, in no particular order */
    private function everywhere(string $text): array
    {
        /** @var list<string> $locales */
        $locales = config('i18n.supported_locales');

        return array_map(
            static fn (string $locale): string => "{$text} ({$locale})",
            array_combine(array_reverse($locales), array_reverse($locales)),
        );
    }

    /** @param array<string, mixed> $attributes */
    private function position(array $attributes = []): Experience
    {
        return Experience::create($attributes + [
            'slug' => 'vantarel-2024',
            'employer' => 'Groupe Vantarel',
            'job_title' => 'Principal Engineer',
            'location' => 'Lille',
            'started_at' => '2024-04-01',
            'ended_at' => '2026-09-30',
            'description' => $this->everywhere("L'atelier"),
            'achievements' => $this->everywhere('- Collecte'),
        ]);
    }

    private function file(): SeedFile
    {
        return SeedFile::experiences();
    }

    /** @param array<string, string> $context what the log must name besides the step */
    private function assertRefused(string $reason, string $step, string $content = 'experiences', array $context = []): void
    {
        file_put_contents($this->file()->path, $before = '<?php return [];');
        $this->spyOnLogs();

        $this->artisan('cms:export-seed', ['content' => $content])->expectsOutputToContain($reason)->assertFailed();

        $this->assertStringEqualsFile($this->file()->path, $before);
        $this->assertLogged('error', 'Seed export refused', ['step' => $step, ...$context]);
    }

    public function test_a_position_is_written_whole_with_its_locales_sorted(): void
    {
        $this->position();

        $this->artisan('cms:export-seed', ['content' => 'experiences'])->assertSuccessful();

        $sorted = $this->everywhere("L'atelier");
        ksort($sorted);
        [$row] = $this->file()->read();
        $this->assertSame(
            ['vantarel-2024', 'Groupe Vantarel', 'Principal Engineer', 'Lille', '2024-04-01', '2026-09-30'],
            [$row['slug'], $row['employer'], $row['job_title'], $row['location'], $row['started_at'], $row['ended_at']],
        );
        $this->assertCount(24, $row['description']);
        $this->assertSame($sorted, $row['description']);
        $this->assertCount(24, $row['achievements']);
    }

    public function test_the_file_names_the_command_that_writes_it_and_the_page_that_says_how(): void
    {
        $this->position();

        $this->artisan('cms:export-seed', ['content' => 'experiences'])->assertSuccessful();

        $header = (string) file_get_contents($this->file()->path);
        $this->assertStringContainsString('`php artisan cms:export-seed experiences`', $header);
        $this->assertStringContainsString('@see docs/cv-timeline.md', $header);
    }

    public function test_two_exports_give_the_same_file(): void
    {
        $this->position();
        $this->position(['slug' => 'autre-2020', 'started_at' => '2020-01-01']);

        $this->artisan('cms:export-seed', ['content' => 'experiences'])->assertSuccessful();
        $first = file_get_contents($this->file()->path);
        $this->artisan('cms:export-seed', ['content' => 'experiences'])->assertSuccessful();

        $this->assertStringEqualsFile($this->file()->path, (string) $first);
    }

    public function test_another_environment_shows_the_same_timeline(): void
    {
        // Still held, without prose nor place, then two positions starting the same month: their ids
        // alone decide which comes first.
        $this->position(['slug' => 'current', 'employer' => 'Current', 'started_at' => '2025-01-01', 'ended_at' => null, 'location' => null, 'description' => null, 'achievements' => null]);
        $this->position(['slug' => 'twin-one', 'employer' => 'Twin one', 'started_at' => '2020-01-01']);
        $this->position(['slug' => 'twin-two', 'employer' => 'Twin two', 'started_at' => '2020-01-01']);
        $timeline = fn (): array => app(CvService::class)->timeline(Experience::mostRecentFirst()->get(), today());
        $here = $timeline();
        $this->assertSame(['Current', 'Twin two', 'Twin one'], array_column($here, 'employer'));

        $this->artisan('cms:export-seed', ['content' => 'experiences'])->assertSuccessful();
        Experience::query()->delete();
        $this->seed(ExperienceSeeder::class);

        // As JSON: it compares the objects by what they hold, and still tells null from an empty text.
        $this->assertSame(json_encode($here, JSON_THROW_ON_ERROR), json_encode($timeline(), JSON_THROW_ON_ERROR));
    }

    public function test_dry_run_writes_nothing(): void
    {
        $this->position();

        $this->artisan('cms:export-seed', ['content' => 'experiences', '--dry-run' => true])->assertSuccessful();

        $this->assertFileDoesNotExist($this->file()->path);
    }

    public function test_the_export_is_logged(): void
    {
        $this->position();
        $this->spyOnLogs();

        $this->artisan('cms:export-seed', ['content' => 'experiences'])->assertSuccessful();

        $this->assertLogged('info', 'Seed data exported', ['step' => 'written', 'content' => 'experiences', 'entries' => 1]);
    }

    public function test_an_empty_timeline_does_not_empty_the_file(): void
    {
        $this->assertRefused('No Experience row to export', 'nothing_to_export');
    }

    public function test_an_unknown_content_is_refused(): void
    {
        $this->position();

        $this->assertRefused('homepage or experiences', 'unknown_content', 'articles');
    }

    /** @return array<string, array{string, string}> the field, and the locale it lacks */
    public static function holes(): array
    {
        return [
            'a translation that did not happen' => ['description', 'lv'],
            'the French erased, its translations still there' => ['description', 'fr'],
            'the second field too' => ['achievements', 'mt'],
        ];
    }

    #[DataProvider('holes')]
    public function test_a_position_incomplete_in_one_locale_is_refused(string $field, string $locale): void
    {
        $this->position(['slug' => 'complete']);
        $this->position(['slug' => 'holed', $field => array_diff_key($this->everywhere('Texte'), [$locale => ''])]);

        $this->assertRefused("'holed.{$field}' is missing in {$locale}.", 'missing_locale', context: ['field' => "holed.{$field}"]);
    }

    public function test_a_locale_the_site_does_not_serve_is_refused(): void
    {
        $this->position(['description' => [...$this->everywhere('Texte'), 'zh' => '文']]);

        $this->assertRefused("Unsupported locale 'zh'", 'unsupported_locale', context: ['field' => 'vantarel-2024.description']);
    }
}
