<?php

declare(strict_types=1);

namespace Tests\Feature\Database;

use App\Models\Experience;
use App\Services\Content\SeedFile;
use App\Services\CvService;
use Database\Seeders\ExperienceSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The positions a deployment puts online (LUMN-146), read from the file that ships and not from a fixture.
 *
 * The export refuses an incomplete timeline, but nothing stops the file from being edited afterwards —
 * and a position delivered once is never replaced: what is wrong here stays online until someone corrects
 * it in the administration.
 */
class ShippedExperiencesTest extends TestCase
{
    use RefreshDatabase;

    private const array PROSE = ['description', 'achievements'];

    /** @return array<string, array<string, mixed>> the positions, by slug */
    private function shipped(): array
    {
        /** @var list<array<string, mixed>> $positions */
        $positions = SeedFile::experiences()->read();
        $this->assertGreaterThanOrEqual(4, count($positions), 'Criterion 1 of LUMN-146: at least four positions.');

        return array_column($positions, null, 'slug');
    }

    /** @return list<string> */
    private function locales(): array
    {
        /** @var list<string> $locales */
        $locales = config('i18n.supported_locales');
        $this->assertCount(24, $locales);
        sort($locales);

        return $locales;
    }

    public function test_every_position_tells_its_story_and_its_achievements_in_every_language(): void
    {
        $locales = $this->locales();

        foreach ($this->shipped() as $slug => $position) {
            foreach (self::PROSE as $field) {
                $texts = $position[$field];
                $this->assertIsArray($texts);

                $carried = array_keys($texts);
                sort($carried);
                $this->assertSame($locales, $carried, "{$slug}, {$field}");

                foreach ($texts as $locale => $text) {
                    $this->assertNotSame('', trim($text), "{$slug}, {$field}, {$locale}: empty");
                    // Identical to the French: a translation that did not happen.
                    $this->assertTrue($locale === 'fr' || $text !== $texts['fr'], "{$slug}, {$field}, {$locale}: in French");
                }
            }
        }
    }

    public function test_every_title_is_in_english_as_the_page_announces_it(): void
    {
        // The page marks them all lang="en" (WCAG 3.1.2): a French one would be read with an English accent.
        $french = '/[à-ÿœ]|\b(?:développeur|concepteur|ingénieur|chef|responsable|web fullstack)/iu';
        foreach (['Développeur PHP', 'Concepteur / Web', 'Chef de projet'] as $sample) {
            $this->assertMatchesRegularExpression($french, $sample);
        }

        foreach ($this->shipped() as $slug => $position) {
            $this->assertDoesNotMatchRegularExpression($french, $position['job_title'], $slug);
        }
    }

    public function test_no_translation_lost_a_paragraph_nor_an_achievement(): void
    {
        $positions = collect($this->shipped())->values()->map(fn (array $position): Experience => new Experience($position));
        // Counted by the service that makes the page: another way of cutting a text would count other pieces.
        $shapes = function (string $locale) use ($positions): array {
            app()->setLocale($locale);

            return array_map(fn (array $row): array => [
                'position' => $row['slug'],
                'hook' => $row['hook'] !== null,
                'paragraphs' => count($row['paragraphs']),
                'achievements' => count($row['achievements']),
            ], app(CvService::class)->timeline($positions, today()));
        };

        $french = $shapes('fr');
        $this->assertGreaterThan(0, min(array_column($french, 'achievements')), 'Criterion 1 of LUMN-146.');

        foreach ($this->locales() as $locale) {
            $this->assertSame($french, $shapes($locale), $locale);
        }
    }

    public function test_every_language_names_the_same_versions(): void
    {
        // « WCAG 2.2 », « PHP 8.6 »: corrected by hand in 24 languages, and easily forgotten in one.
        $versions = static function (string $text): array {
            preg_match_all('/\d+\.\d+/', $text, $found);
            sort($found[0]);

            return $found[0];
        };
        $named = [];

        foreach ($this->shipped() as $slug => $position) {
            foreach (self::PROSE as $field) {
                $french = $versions($position[$field]['fr']);
                array_push($named, ...$french);

                foreach ($position[$field] as $locale => $text) {
                    $this->assertSame($french, $versions($text), "{$slug}, {$field}, {$locale}");
                }
            }
        }
        // What the browser tests scan the site against: helpers/axe.js.
        $this->assertContains('2.2', $named);
    }

    public function test_nothing_personal_nor_any_markup_ships_with_them(): void
    {
        // The repository is public, and the facts come from a LinkedIn export that holds an address and a telephone.
        $refused = [
            'an e-mail address' => '/[\w.+-]+@[\w-]+\.\w{2,}/u',
            'a telephone number' => '/(?:\+|\b00?)\d(?:[ .-]?\d){8,}/',
            'markup' => '/<\/?[a-z][^>]*>|&[a-z]+;/i',
        ];
        foreach (['someone@example.test', '06 12 34 56 78', '<b>'] as $at => $sample) {
            $this->assertMatchesRegularExpression(array_values($refused)[$at], $sample);
        }

        foreach ($this->shipped() as $slug => $position) {
            $texts = [$position['employer'], $position['job_title'], $position['location'] ?? '', ...array_values($position['description']), ...array_values($position['achievements'])];

            foreach ($refused as $what => $pattern) {
                foreach ($texts as $text) {
                    $this->assertDoesNotMatchRegularExpression($pattern, $text, "{$slug} holds {$what}");
                }
            }
        }
    }

    public function test_the_page_the_browser_tests_look_at_shows_the_file_and_leaves_the_database_alone(): void
    {
        // Told here and not in the browser: the fictional career of its database has as many positions.
        $kept = Experience::create(['slug' => 'in-the-database', 'employer' => 'Vantarel', 'job_title' => 'Engineer', 'started_at' => '2020-01-01']);

        $page = $this->get('/e2e/shipped-cv/de')->assertOk()->assertSeeHtml('<html lang="de"')->assertDontSee('in-the-database');

        foreach ($this->shipped() as $slug => $position) {
            $page->assertSeeHtml('id="'.$slug.'"')->assertSee(trim(strtok($position['description']['de'], "\n")));
        }
        $this->assertSame([$kept->id], Experience::pluck('id')->all());
    }

    public function test_a_deployment_puts_all_of_them_on_the_page(): void
    {
        $this->seed(ExperienceSeeder::class);

        $page = $this->get('/fr/cv')->assertOk();

        foreach ($this->shipped() as $slug => $position) {
            $page->assertSeeHtml('id="'.$slug.'"')->assertSee($position['employer'])->assertSee($position['job_title']);
        }
        $this->assertSame(count($this->shipped()), Experience::count());
    }
}
