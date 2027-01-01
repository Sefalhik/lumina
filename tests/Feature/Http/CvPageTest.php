<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use App\Models\Experience;
use App\Services\CvLineMap;
use Dom\Element;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/**
 * The CV page as it is served (LUMN-175): the map, the line beside the positions and the positions, from
 * the database to the HTML. What is computed is proven in CvLineMapTest and CvServiceTest, what only a
 * browser can tell in tests/e2e/cv.spec.js.
 */
class CvPageTest extends TestCase
{
    use ReadsPages, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-20 12:00:00');
    }

    private function page(string $locale = 'fr'): HTMLDocument
    {
        return HTMLDocument::createFromString((string) $this->get("/{$locale}/cv")->assertOk()->getContent(), LIBXML_NOERROR);
    }

    /** @return list<string|null> */
    private function attributes(HTMLDocument $page, string $selector, string $name): array
    {
        return array_map(
            static fn (Element $element): ?string => $element->getAttribute($name),
            array_values(iterator_to_array($page->querySelectorAll($selector))),
        );
    }

    /** @param array<string, string|null> $prose in French, by field */
    private function position(string $slug, string $startedAt, ?string $endedAt = null, array $attributes = [], array $prose = []): Experience
    {
        $experience = new Experience([
            'slug' => $slug,
            'employer' => ucfirst($slug),
            'job_title' => "Job at {$slug}",
            'started_at' => $startedAt,
            'ended_at' => $endedAt,
            ...$attributes,
        ]);

        foreach ($prose as $field => $text) {
            $experience->setTranslation($field, 'fr', $text);
        }

        $experience->save();

        return $experience;
    }

    /** A first job, a company of one's own since, and the job of today. */
    private function career(): void
    {
        $this->position('vantarel', '2009-01-01', '2016-01-31');
        $this->position('atelier', '2016-01-01');
        $this->position('meridian', '2018-12-01', null, ['location' => 'Lille'], [
            'description' => "Une accroche.\n\nUn récit.\n\nSa suite,\nsur deux lignes.",
            'achievements' => "- Première réalisation\n- Seconde réalisation",
        ]);
    }

    public function test_a_title_says_it_is_in_english_whatever_the_language_of_the_page(): void
    {
        $this->position('meridian', '2020-01-01', prose: ['description' => 'Une histoire.']);

        foreach (['fr', 'de', 'en'] as $locale) {
            $page = $this->page($locale);

            $this->assertSame([$locale], $this->attributes($page, 'html', 'lang'));
            $this->assertSame(['en'], $this->attributes($page, 'main article h3', 'lang'));
            // The title alone: the story beside it is in the language of the page.
            $this->assertSame(['en'], $this->attributes($page, 'main [lang]', 'lang'));
        }
    }

    public function test_the_map_and_the_upright_line_lead_to_every_position(): void
    {
        $this->career();
        $page = $this->page();
        $positions = $this->attributes($page, 'main article', 'id');

        $this->assertSame(['meridian', 'atelier', 'vantarel'], $positions);
        $this->assertSame(['#meridian', '#atelier', '#vantarel'], $this->attributes($page, 'nav[data-section-spy] a', 'href'));
        // A career reads from left to right on the map, from the latest down everywhere else.
        $this->assertSame(['#vantarel', '#atelier', '#meridian'], $this->attributes($page, '.cv-map a', 'href'));
    }

    public function test_the_map_shows_everything_that_was_computed(): void
    {
        $this->career();
        $page = $this->page();
        $map = app(CvLineMap::class)->draw(Experience::all());
        $this->assertNotNull($map);
        [$main, $side] = $map['lines'];

        $this->assertSame(["0 0 {$map['width']} {$map['height']}"], $this->attributes($page, '.cv-map svg', 'viewBox'));
        // The main line is drawn last, over the branch that leaves it.
        $this->assertSame([$side['path'], $main['path']], $this->attributes($page, '.cv-map-line', 'd'));
        $this->assertSame([$side['arrow'], $main['arrow']], $this->attributes($page, '.cv-map-arrow', 'd'));
        $this->assertSame([$side['path']], $this->attributes($page, '.cv-map-line-side', 'd'));
        $this->assertSame([$side['arrow']], $this->attributes($page, '.cv-map-arrow-side', 'd'));

        foreach ($map['stations'] as $station) {
            $at = "[data-station=\"{$station['slug']}\"]";
            $this->assertSame([(string) $station['x']], $this->attributes($page, "{$at} circle", 'cx'));
            $this->assertSame([(string) $station['y']], $this->attributes($page, "{$at} circle", 'cy'));
            $this->assertCount($station['is_current'] ? 1 : 0, $page->querySelectorAll("{$at} .cv-map-stop-current"));
            $this->assertSame([...array_column($station['label'], 'text'), $station['years']], $this->texts($page, "{$at} text"));
            $this->assertSame(array_map(strval(...), [...array_column($station['label'], 'y'), $station['years_y']]), $this->attributes($page, "{$at} text", 'y'));
            $this->assertSame([(string) $station['x']], array_values(array_unique($this->attributes($page, "{$at} text", 'x'))));
        }
    }

    public function test_the_lists_are_lists_and_every_tag_is_closed(): void
    {
        $this->career();

        // A browser repairs a tag left open, and so does every other test of this page: it is asked here.
        libxml_use_internal_errors(true);
        $page = HTMLDocument::createFromString((string) $this->get('/fr/cv')->getContent());
        $mistakes = array_map(static fn (\LibXMLError $error): string => "{$error->line}: ".trim($error->message), libxml_get_errors());
        libxml_clear_errors();
        libxml_use_internal_errors(false);

        $this->assertSame([], $mistakes);
        $this->assertCount(3, $page->querySelectorAll('nav[data-section-spy] > ol > li > a'));
        $this->assertCount(3, $page->querySelectorAll('section > ol > li > article'));
        $this->assertCount(2, $page->querySelectorAll('#meridian .cv-facts > ul > li'));
    }

    public function test_the_headings_give_the_outline_of_the_page(): void
    {
        $this->career();
        $page = $this->page();

        $this->assertSame([__('cv.subtitle').' — Laurent Bernard-Cardascia'], $this->texts($page, 'title'));
        $this->assertSame([__('cv.meta_description')], $this->attributes($page, 'meta[name="description"]', 'content'));
        $this->assertSame(['// '.__('cv.subtitle')], $this->texts($page, 'main header:has(h1) > p'));
        $this->assertSame([
            __('cv.heading'),
            __('cv.experience_heading'),
            'Job at meridian', __('cv.achievements_label'),
            'Job at atelier',
            'Job at vantarel',
        ], $this->texts($page, 'main h1, main h2, main h3, main h4'));
        // Each region is named by one of them.
        $named = $this->attributes($page, 'main [aria-labelledby]', 'aria-labelledby');
        $this->assertSame(['cv-stops', 'experience-heading', 'meridian-title', 'atelier-title', 'vantarel-title'], $named);

        foreach ($named as $id) {
            $this->assertNotSame('', $this->texts($page, "#{$id}")[0]);
        }
    }

    public function test_a_position_held_beside_the_others_has_a_stop_of_its_own_kind(): void
    {
        $this->career();
        $page = $this->page();

        $this->assertSame(['#atelier'], $this->attributes($page, '.cv-stop-side', 'href'));
        $this->assertCount(3, $page->querySelectorAll('.cv-stop > .cv-stop-track + .cv-stop-mark'));
    }

    public function test_the_map_is_silent_and_out_of_the_keyboard_s_way(): void
    {
        $this->career();
        $page = $this->page();

        $this->assertSame('true', $page->querySelector('.cv-map')?->getAttribute('aria-hidden'));
        $this->assertSame(['-1', '-1', '-1'], $this->attributes($page, '.cv-map a', 'tabindex'));
    }

    public function test_a_position_held_beside_the_others_is_said_so_in_words(): void
    {
        $this->career();
        $page = $this->page();

        $this->assertSame([
            'Meridian 12/2018 — aujourd’hui',
            'Atelier 01/2016 — aujourd’hui En parallèle',
            'Vantarel 01/2009 — 01/2016',
        ], $this->texts($page, 'nav[data-section-spy] a'));
        $this->assertSame(['Ligne principale', 'En parallèle'], $this->texts($page, '.cv-map p > span'));
    }

    /** « 11/2016 » is a fraction for a voice: « onze 2016èmes » (LUMN-257). */
    public function test_a_period_is_shown_in_figures_and_said_in_words_in_the_contents_as_in_the_position(): void
    {
        $this->career();
        $page = $this->page();

        $this->assertSame('Vantarel janvier 2009 — janvier 2016', $this->said($page, 'nav[data-section-spy] a')[2]);
        $this->assertContains('janvier 2009 — janvier 2016', $this->said($page, '#vantarel header p'));
        $this->assertContains('01/2009 — 01/2016', $this->texts($page, '#vantarel header p'));
    }

    public function test_a_career_on_one_line_needs_no_legend(): void
    {
        $this->position('first', '2010-01-01', '2011-01-31');
        $this->position('second', '2012-01-01');
        $page = $this->page();

        $this->assertCount(1, $page->querySelectorAll('.cv-map svg'));
        $this->assertCount(0, $page->querySelectorAll('.cv-map p'));
        $this->assertStringNotContainsString('En parallèle', (string) $page->querySelector('main')?->textContent);
    }

    public function test_a_position_shows_its_hook_its_story_and_its_achievements_apart(): void
    {
        $this->career();
        $position = $this->page()->querySelector('#meridian');
        $this->assertNotNull($position);

        $this->assertSame(['Job at meridian'], $this->texts($position, 'h3'));
        $this->assertSame(['Meridian · Lille', '12/2018 — aujourd’hui', '8 ans 1 mois En poste'], $this->texts($position, 'header p'));
        $this->assertSame(['Meridian, Lille', 'décembre 2018 — aujourd’hui', '8 ans 1 mois En poste'], $this->said($position, 'header p'));
        $this->assertSame(['Une accroche.'], $this->texts($position, '.cv-hook'));
        $this->assertSame(['Une accroche.', 'Un récit.', 'Sa suite, sur deux lignes.'], $this->texts($position, '.cv-story p'));
        $this->assertSame(['Réalisations'], $this->texts($position, 'h4'));
        $this->assertSame(['Première réalisation', 'Seconde réalisation'], $this->texts($position, 'li'));
    }

    public function test_a_position_shows_nothing_for_what_it_does_not_have(): void
    {
        $this->position('bare', '2030-01-01', null, ['location' => null]);
        $this->position('told', '2012-01-01', '2012-12-31', [], ['description' => 'Un seul paragraphe.']);
        $this->position('done', '2011-01-01', '2011-12-31', [], ['achievements' => '- Une seule']);
        $page = $this->page();

        // Neither a place, nor a duration before its first day, nor an empty frame.
        $this->assertSame(['Bare', '01/2030 — aujourd’hui', 'En poste'], $this->texts($page, '#bare header p'));
        $this->assertSame(['En poste'], $this->texts($page, '#bare header p + p > span'));
        $this->assertCount(0, $page->querySelectorAll('#bare .cv-position-body'));
        $this->assertSame(['Un seul paragraphe.'], $this->texts($page, '#told .cv-position-body > *'));
        $this->assertCount(0, $page->querySelectorAll('#told .cv-hook'));
        $this->assertSame(['Réalisations Une seule'], $this->texts($page, '#done .cv-position-body > *'));
    }

    /** @return array<string, array{int}> */
    public static function careersWithoutAMap(): array
    {
        return [
            'none' => [0],
            'one' => [1],
            'more than can be read' => [CvLineMap::MOST_STATIONS + 1],
        ];
    }

    #[DataProvider('careersWithoutAMap')]
    public function test_a_career_without_a_map_keeps_its_positions(int $positions): void
    {
        for ($n = 1; $n <= $positions; $n++) {
            $this->position("job-{$n}", (2000 + $n).'-01-01', (2000 + $n).'-12-31');
        }

        $page = $this->page();

        $this->assertCount(0, $page->querySelectorAll('.cv-map'));
        $this->assertCount($positions, $page->querySelectorAll('main article'));
        $this->assertCount($positions, $page->querySelectorAll('nav[data-section-spy] a'));
        $this->assertSame($positions === 0, str_contains((string) $page->querySelector('main')?->textContent, __('cv.empty')));
        // No navigation at all rather than an empty one.
        $this->assertCount($positions === 0 ? 0 : 1, $page->querySelectorAll('nav[data-section-spy]'));
    }

    /** @return array<string, array{string, string, string, string}> */
    public static function languages(): array
    {
        return [
            'German' => ['de', '8 Jahre 1 Monat', 'Die Haltestellen', 'Parallele Linie'],
            'Greek' => ['el', '8 έτη 1 μήνας', 'Στάσεις', 'Παράλληλη γραμμή'],
        ];
    }

    #[DataProvider('languages')]
    public function test_the_page_speaks_the_language_it_is_asked_in(string $locale, string $duration, string $stops, string $beside): void
    {
        $this->career();
        $page = $this->page($locale);

        $this->assertStringContainsString($duration, $this->texts($page, '#meridian header')[0]);
        $this->assertSame([$stops], $this->texts($page, '#cv-stops'));
        $this->assertStringEndsWith($beside, $this->texts($page, 'nav[data-section-spy] a')[1]);
        // Prose that has not been translated yet stays in French rather than vanish.
        $this->assertSame(['Une accroche.'], $this->texts($page, '.cv-hook'));
    }

    public function test_what_an_administrator_types_is_text_and_nothing_else(): void
    {
        $hostile = '<img src=x onerror=alert(1)>';
        $this->position('first', '2010-01-01', '2011-01-31');
        $this->position('hostile', '2012-01-01', null, ['employer' => $hostile, 'job_title' => $hostile, 'location' => $hostile], [
            'description' => "{$hostile}\n\n{$hostile}",
            'achievements' => "- {$hostile}",
        ]);
        $page = $this->page();

        $this->assertCount(0, $page->querySelectorAll('main img, main [onerror]'));
        $this->assertSame([$hostile, $hostile], $this->texts($page, '#hostile .cv-story p'));
        $this->assertSame([$hostile], $this->texts($page, '#hostile li'));
        // Cut to fit between two stations, and still text.
        $this->assertSame('<img src=x', $this->texts($page, '[data-station="hostile"] text')[0]);
    }

    public function test_the_page_carries_no_style_the_security_policy_would_refuse(): void
    {
        $this->career();

        $this->assertCount(0, $this->page()->querySelectorAll('main [style], main style'));
    }

    /** @return array<string, array{int}> */
    public static function numbersOfPositions(): array
    {
        return ['one' => [1], 'two' => [2], 'twelve' => [12]];
    }

    /**
     * The positions, and the identity the footer links come from. A section that adds a query to this page
     * changes this number knowingly; what must never happen is that it follows the number of positions.
     */
    #[DataProvider('numbersOfPositions')]
    public function test_the_page_costs_two_queries_however_many_positions_it_has(int $positions): void
    {
        for ($n = 1; $n <= $positions; $n++) {
            $this->position("job-{$n}", (2000 + $n).'-01-01', null, [], ['description' => 'Un.', 'achievements' => '- Un']);
        }

        DB::enableQueryLog();
        $this->assertCount($positions, $this->page()->querySelectorAll('main article'));

        $tables = array_map(static fn (array $query): string => (string) preg_replace('/^.* from "(\w+)".*$/s', '$1', $query['query']), DB::getQueryLog());
        sort($tables);
        $this->assertSame(['experiences', 'site_identities'], $tables);
    }
}
