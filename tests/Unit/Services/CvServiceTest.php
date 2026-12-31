<?php

declare(strict_types=1);

namespace Tests\Unit\Services;

use App\Models\Experience;
use App\Services\CvLineMap;
use App\Services\CvService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class CvServiceTest extends TestCase
{
    private CvService $service;

    protected function setUp(): void
    {
        parent::setUp();

        $this->service = new CvService(new CvLineMap);
    }

    /** @param array<string, mixed> $attributes */
    private function experience(array $attributes = []): Experience
    {
        return new Experience(array_merge([
            'slug' => 'elosi-2024',
            'employer' => 'Elosi',
            'job_title' => 'Tech Lead',
            'started_at' => '2024-04-01',
        ], $attributes));
    }

    /**
     * The row of one position, on 2026-12-20.
     *
     * @param  array<string, mixed>  $attributes
     * @param  array<string, string|null>  $prose  in the language of the page
     * @return array<string, mixed>
     */
    private function row(array $attributes, array $prose = []): array
    {
        $experience = $this->experience($attributes);

        foreach ($prose as $field => $text) {
            $experience->setTranslation($field, app()->getLocale(), (string) $text);
        }

        return $this->timeline([$experience])[0];
    }

    /**
     * @param  list<Experience>  $experiences
     * @return list<array<string, mixed>>
     */
    private function timeline(array $experiences): array
    {
        return $this->service->timeline($this->collect($experiences), CarbonImmutable::parse('2026-12-20'));
    }

    /** @param list<Experience> $experiences */
    private function collect(array $experiences): Collection
    {
        /** @var Collection<int, Experience> */
        return new Collection($experiences);
    }

    public function test_empty_collection_yields_an_empty_timeline(): void
    {
        $this->assertSame([], $this->timeline([]));
    }

    public function test_timeline_is_sorted_most_recent_first(): void
    {
        // Handed over unsorted on purpose: the page must not depend on how the
        // records happened to be fetched.
        $timeline = $this->timeline([
            $this->experience(['employer' => 'Ancien', 'started_at' => '2015-01-01', 'ended_at' => '2019-01-01']),
            $this->experience(['employer' => 'Récent', 'started_at' => '2024-04-01']),
            $this->experience(['employer' => 'Milieu', 'started_at' => '2019-02-01', 'ended_at' => '2024-03-01']),
        ]);

        $this->assertSame(['Récent', 'Milieu', 'Ancien'], array_column($timeline, 'employer'));
    }

    public function test_a_row_carries_the_slug_its_panel_is_reached_by(): void
    {
        $this->assertSame('elosi-2024', $this->row([])['slug']);
    }

    public function test_a_row_says_whether_the_position_was_held_beside_the_others(): void
    {
        $timeline = $this->timeline([
            $this->experience(['slug' => 'main', 'started_at' => '2020-01-01']),
            $this->experience(['slug' => 'side', 'started_at' => '2010-01-01']),
            $this->experience(['slug' => 'before', 'started_at' => '2005-01-01', 'ended_at' => '2009-01-31']),
        ]);

        $this->assertSame(['main' => false, 'side' => true, 'before' => false], array_column($timeline, 'is_beside', 'slug'));
    }

    public function test_a_position_without_an_end_date_is_current(): void
    {
        $timeline = $this->timeline([
            $this->experience(['ended_at' => null]),
        ]);

        $this->assertTrue($timeline[0]['is_current']);
    }

    public function test_a_position_with_an_end_date_is_not_current(): void
    {
        $timeline = $this->timeline([
            $this->experience(['ended_at' => '2026-01-31']),
        ]);

        $this->assertFalse($timeline[0]['is_current']);
    }

    public function test_current_period_ends_with_the_present_label(): void
    {
        $period = $this->service->period($this->experience(['started_at' => '2024-04-01']));

        $this->assertSame('04/2024 — '.__('cv.period_present'), $period);
    }

    public function test_past_period_shows_both_bounds(): void
    {
        $period = $this->service->period($this->experience([
            'started_at' => '2019-02-01',
            'ended_at' => '2024-03-31',
        ]));

        $this->assertSame('02/2019 — 03/2024', $period);
    }

    public function test_a_blank_location_is_no_location(): void
    {
        $this->assertNull($this->row(['location' => '   '])['location']);
        $this->assertSame('Lille', $this->row(['location' => ' Lille '])['location']);
    }

    public function test_the_workplace_is_apart_for_the_eye_and_a_pause_for_the_ear(): void
    {
        $this->assertSame(['drawn' => 'SNCF · Lille', 'said' => 'SNCF, Lille'], $this->row(['employer' => 'SNCF', 'location' => ' Lille '])['workplace']);
        $this->assertSame(['drawn' => 'SNCF', 'said' => 'SNCF'], $this->row(['employer' => 'SNCF', 'location' => '  '])['workplace']);
        $this->assertSame(['drawn' => '0 · 1', 'said' => '0, 1'], $this->row(['employer' => '0', 'location' => '1'])['workplace']);
    }

    // ── The story ─────────────────────────────────────────────────────────────

    /** @return array<string, array{string|null, string|null, list<string>}> the prose, its hook, its paragraphs */
    public static function stories(): array
    {
        return [
            'nothing' => [null, null, []],
            'blank' => ["  \n \n ", null, []],
            'a single paragraph is no hook: there is nothing it leads to' => ['  Direction technique.  ', null, ['Direction technique.']],
            'the first of several is the hook' => ["Premier contact.\n\nDes archives.\n\nUne lampe.", 'Premier contact.', ['Des archives.', 'Une lampe.']],
            'more blank lines than needed' => ["\n\nUn.\n\n\n  \nDeux.\n\n", 'Un.', ['Deux.']],
            'a blank line that holds spaces' => ["Un.\n  \nDeux.", 'Un.', ['Deux.']],
            'a zero is a thing said' => ["0\n\nUn.", '0', ['Un.']],
            'the line endings a form sends' => ["Un.\r\n\r\nDeux,\r\nsuite.", 'Un.', ["Deux,\nsuite."]],
            'a line break inside a paragraph is kept' => ["Un.\n\nDeux,\nsuite.", 'Un.', ["Deux,\nsuite."]],
        ];
    }

    /** @param list<string> $paragraphs */
    #[DataProvider('stories')]
    public function test_a_story_opens_on_its_hook(?string $prose, ?string $hook, array $paragraphs): void
    {
        $row = $this->row([], ['description' => $prose]);

        $this->assertSame([$hook, $paragraphs], [$row['hook'], $row['paragraphs']]);
    }

    /** @return array<string, array{string|null, list<string>}> */
    public static function achievements(): array
    {
        return [
            'nothing' => [null, []],
            'blank' => [" \n ", []],
            'one per line, with a dash' => ["- Collecte\n- Réparations", ['Collecte', 'Réparations']],
            'without one' => ["Collecte\nRéparations", ['Collecte', 'Réparations']],
            'other marks, and spaces' => ["  • Un\n* Deux\n–  Trois", ['Un', 'Deux', 'Trois']],
            'a zero is a thing said' => ["- 0\n- Un", ['0', 'Un']],
            'a dash alone, and empty lines' => ["- Un\n-\n\n- \n- Deux", ['Un', 'Deux']],
            'the line endings a form sends' => ["- Un\r\n- Deux\r\n", ['Un', 'Deux']],
            'a dash that belongs to the text' => ["-20 % de temps\n- mise en ligne - sans coupure", ['-20 % de temps', 'mise en ligne - sans coupure']],
        ];
    }

    /** @param list<string> $expected */
    #[DataProvider('achievements')]
    public function test_each_line_of_the_achievements_is_one(?string $prose, array $expected): void
    {
        $this->assertSame($expected, $this->row([], ['achievements' => $prose])['achievements']);
    }

    // ── How long ──────────────────────────────────────────────────────────────

    /** @return array<string, array{string, string|null, string|null}> on 2026-12-20 */
    public static function durations(): array
    {
        return [
            'both months count, as on LinkedIn' => ['2018-12-01', '2024-04-30', '5 ans 5 mois'],
            'less than a year' => ['2014-05-01', '2014-08-31', '4 mois'],
            'a whole year' => ['2013-01-01', '2013-12-31', '1 an'],
            'a month' => ['2013-01-15', '2013-01-20', '1 mois'],
            'still held' => ['2024-04-01', null, '2 ans 9 mois'],
            'started this month' => ['2026-12-01', null, '1 mois'],
            'not started yet' => ['2027-01-01', null, null],
        ];
    }

    #[DataProvider('durations')]
    public function test_a_position_lasts_its_first_and_last_months_included(string $startedAt, ?string $endedAt, ?string $expected): void
    {
        $duration = $this->row(['started_at' => $startedAt, 'ended_at' => $endedAt])['duration'];

        // ICU keeps a number and its unit together with a space that does not break.
        $this->assertSame($expected, $duration === null ? null : preg_replace('/\s/u', ' ', $duration));
    }

    public function test_a_duration_is_said_in_the_language_of_the_page_with_its_plurals(): void
    {
        $said = function (string $locale, string $endedAt): string {
            app()->setLocale($locale);

            return (string) preg_replace('/\s/u', ' ', (string) $this->row(['started_at' => '2010-01-01', 'ended_at' => $endedAt])['duration']);
        };

        $this->assertSame('1 Jahr 1 Monat', $said('de', '2011-01-31'));
        $this->assertSame('5 years 2 months', $said('en', '2015-02-28'));
        // Polish has one form for two and another for five.
        $this->assertSame('2 lata 5 miesięcy', $said('pl', '2012-05-31'));
        $this->assertSame('5 lat 2 miesiące', $said('pl', '2015-02-28'));
    }

    public function test_every_language_of_the_site_has_its_durations(): void
    {
        /** @var list<string> $locales */
        $locales = config('i18n.supported_locales');

        foreach ($locales as $locale) {
            app()->setLocale($locale);
            $this->assertMatchesRegularExpression('/^5\D+3\D+$/u', (string) $this->row(['started_at' => '2010-01-01', 'ended_at' => '2015-03-31'])['duration'], $locale);
        }
    }
}
