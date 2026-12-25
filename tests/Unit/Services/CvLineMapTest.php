<?php

declare(strict_types=1);

namespace Tests\Unit\Services;

use App\Models\Experience;
use App\Services\CvLineMap;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Where each position of a career stands on the map (LUMN-175): its order, its line, its name cut to
 * fit. Positions are written "first month – last month", without a last one while they are held.
 */
class CvLineMapTest extends TestCase
{
    /** @param array<string, string> $positions by slug: "2018-12 2024-04", or "2024-04" while held */
    private function draw(array $positions): ?array
    {
        return (new CvLineMap)->draw(collect($positions)->map(static function (string $period, string $slug): Experience {
            [$start, $end] = [...explode(' ', $period), null];

            return new Experience([
                'slug' => $slug,
                'employer' => strtoupper($slug),
                'job_title' => 'Developer',
                'started_at' => "{$start}-01",
                'ended_at' => $end === null ? null : date('Y-m-t', (int) strtotime("{$end}-01")),
            ]);
        })->values());
    }

    /** @return array<string, int> the line of each station, the main one being 0, in the order of the map */
    private function lines(array $positions): array
    {
        return array_column($this->draw($positions)['stations'] ?? [], 'line', 'slug');
    }

    public function test_a_career_of_fewer_than_two_positions_has_no_map(): void
    {
        $this->assertNull($this->draw([]));
        $this->assertNull($this->draw(['one' => '2018-12']));
    }

    public function test_a_career_too_long_to_stay_readable_has_no_map(): void
    {
        $career = static fn (int $positions): array => collect(range(1, $positions))
            ->mapWithKeys(static fn (int $n): array => ["p{$n}" => (2000 + $n).'-01 '.(2000 + $n).'-12'])->all();

        $this->assertCount(CvLineMap::MOST_STATIONS, $this->draw($career(CvLineMap::MOST_STATIONS))['stations']);
        $this->assertNull($this->draw($career(CvLineMap::MOST_STATIONS + 1)));
    }

    /** @return array<string, array{array<string, string>, array<string, int>}> */
    public static function careers(): array
    {
        return [
            'one after the other, with a gap' => [['a' => '2009-01 2011-02', 'b' => '2013-01 2013-12'], ['a' => 0, 'b' => 0]],
            'left and taken in the same month' => [['a' => '2018-12 2024-04', 'b' => '2024-04'], ['a' => 0, 'b' => 0]],
            'one month more, and they ran together' => [['a' => '2018-12 2024-05', 'b' => '2024-04'], ['a' => 1, 'b' => 0]],
            'held beside all that followed' => [['a' => '2014-12 2016-01', 'side' => '2016-01', 'b' => '2016-11 2018-12', 'c' => '2018-12'], ['a' => 0, 'side' => 1, 'b' => 0, 'c' => 0]],
            'held long ago, and over' => [['side' => '2010-01 2012-06', 'a' => '2011-01 2013-01', 'b' => '2013-01'], ['side' => 1, 'a' => 0, 'b' => 0]],
            'two at once beside the others' => [['x' => '2010-01', 'y' => '2011-01', 'a' => '2012-01 2013-01', 'b' => '2013-01'], ['x' => 1, 'y' => 2, 'a' => 0, 'b' => 0]],
            'two beside the others, the second begun before the first was over' => [['x' => '2010-01 2011-06', 'y' => '2011-01', 'a' => '2012-01'], ['x' => 1, 'y' => 2, 'a' => 0]],
            'two in turn beside the others share a line' => [['x' => '2010-01 2011-06', 'a' => '2011-01 2012-01', 'b' => '2012-01 2013-01', 'y' => '2013-01 2014-06', 'c' => '2014-01'], ['x' => 1, 'a' => 0, 'b' => 0, 'y' => 1, 'c' => 0]],
            'two that start the same month' => [['a' => '2020-01', 'b' => '2020-01'], ['a' => 1, 'b' => 0]],
            'all of them still held' => [['a' => '2010-01', 'b' => '2011-01', 'c' => '2012-01'], ['a' => 1, 'b' => 2, 'c' => 0]],
        ];
    }

    /**
     * @param  array<string, string>  $positions
     * @param  array<string, int>  $expected
     */
    #[DataProvider('careers')]
    public function test_a_position_still_held_when_the_next_one_starts_has_a_line_of_its_own(array $positions, array $expected): void
    {
        $this->assertSame($expected, $this->lines($positions));
    }

    public function test_the_order_the_positions_come_in_changes_nothing(): void
    {
        $career = ['a' => '2014-12 2016-01', 'side' => '2016-01', 'b' => '2016-11 2018-12', 'c' => '2018-12'];

        $this->assertSame($this->draw($career), $this->draw(array_reverse($career, true)));
    }

    public function test_two_positions_of_the_same_day_keep_the_order_they_were_entered_in(): void
    {
        // The page hands them over the latest first; the map reads the other way round.
        $entered = static fn (int $id, string $slug): Experience => (new Experience(['slug' => $slug, 'employer' => 'E', 'started_at' => '2020-01-01']))->forceFill(['id' => $id]);
        $map = (new CvLineMap)->draw(collect([$entered(2, 'second'), $entered(1, 'first')]));

        $this->assertSame(['first', 'second'], array_column($map['stations'], 'slug'));
    }

    public function test_stations_are_evenly_spaced_from_the_first_position_to_the_last_one(): void
    {
        $map = $this->draw(['a' => '2009-01 2011-02', 'b' => '2013-01 2013-12', 'side' => '2016-01', 'c' => '2024-04']);
        $across = array_column($map['stations'], 'x');

        $this->assertSame(['a', 'b', 'side', 'c'], array_column($map['stations'], 'slug'));
        $this->assertSame([CvLineMap::STEP], array_values(array_unique([$across[1] - $across[0], $across[2] - $across[1], $across[3] - $across[2]])));
        $this->assertLessThan($map['width'], $across[3]);
    }

    public function test_a_station_says_its_years_and_whether_the_position_is_held(): void
    {
        $stations = array_column($this->draw(['a' => '2009-01 2011-02', 'b' => '2013-01 2013-12', 'c' => '2024-04'])['stations'], null, 'slug');

        $this->assertSame(['2009 — 2011', '2013', '2024 —'], array_column($stations, 'years'));
        $this->assertSame([false, false, true], array_column($stations, 'is_current'));
    }

    public function test_a_line_goes_on_past_its_last_station_only_while_a_position_is_held(): void
    {
        $lines = fn (array $positions): array => array_map(static fn (array $line): bool => $line['arrow'] !== null, $this->draw($positions)['lines']);

        $this->assertSame([true], $lines(['a' => '2009-01 2011-02', 'b' => '2013-01']));
        $this->assertSame([false], $lines(['a' => '2009-01 2011-02', 'b' => '2013-01 2013-12']));
        $this->assertSame([false, true], $lines(['side' => '2009-01', 'a' => '2010-01 2011-02']));
        $this->assertSame([true, false], $lines(['side' => '2009-01 2010-12', 'a' => '2010-01']));
    }

    public function test_a_main_line_that_is_over_stops_at_its_last_station(): void
    {
        $map = $this->draw(['a' => '2009-01 2011-02', 'b' => '2013-01 2013-12']);
        [$a, $b] = $map['stations'];

        $this->assertSame("M{$a['x']} {$a['y']}H{$b['x']}", $map['lines'][0]['path']);
    }

    public function test_an_arrow_points_at_the_end_of_its_own_line(): void
    {
        $map = $this->draw(['side' => '2009-01', 'a' => '2010-01']);
        $end = $map['width'] - CvLineMap::TAIL;
        $tips = array_map(static function (array $line): array {
            preg_match('/^M(\d+) (\d+)l(\d+) (\d+)/', (string) $line['arrow'], $move);

            return [(int) $move[1] + (int) $move[3], (int) $move[2] + (int) $move[4]];
        }, $map['lines']);

        $this->assertSame([[$end, $map['stations'][1]['y']], [$end, $map['stations'][0]['y']]], $tips);
    }

    public function test_the_lines_are_drawn_through_their_stations_and_inside_the_map(): void
    {
        $map = $this->draw(['a' => '2014-12 2016-01', 'side' => '2016-01', 'b' => '2016-11 2018-12', 'c' => '2018-12']);
        [$a, $side, , $c] = $map['stations'];
        [$main, $aside] = $map['lines'];
        $tail = $map['width'] - CvLineMap::TAIL;

        $this->assertSame("M{$a['x']} {$a['y']}H{$tail}", $main['path']);
        // Leaves the main line after the station before it, and reaches its own level before its own.
        $this->assertMatchesRegularExpression("/^M{$a['x']} {$a['y']}H(\d+)L(\d+) {$side['y']}H{$tail}$/", $aside['path']);
        preg_match('/H(\d+)L(\d+) /', $aside['path'], $turn);
        $this->assertTrue($a['x'] < (int) $turn[1] && (int) $turn[1] < (int) $turn[2] && (int) $turn[2] < $side['x']);
        $this->assertGreaterThan($side['y'], $map['height']);
        $this->assertLessThan($tail, $c['x']);
    }

    public function test_a_line_that_ends_stops_before_the_next_station_it_does_not_reach(): void
    {
        $map = $this->draw(['side' => '2010-01 2012-06', 'a' => '2011-01 2013-01', 'b' => '2013-01']);
        [$side, $a, $b] = $map['stations'];

        // Nothing before it to leave from: it starts at its own station.
        $this->assertMatchesRegularExpression("/^M{$side['x']} {$side['y']}H(\d+)$/", $map['lines'][1]['path']);
        preg_match('/H(\d+)$/', $map['lines'][1]['path'], $end);
        $this->assertTrue($a['x'] < (int) $end[1] && (int) $end[1] < $b['x']);
    }

    public function test_a_line_never_leaves_from_a_main_line_that_has_not_begun(): void
    {
        $map = $this->draw(['a' => '2010-01', 'b' => '2011-01', 'c' => '2012-01']);
        [$a, $b, $c] = $map['stations'];

        $this->assertStringStartsWith("M{$c['x']} {$c['y']}H", $map['lines'][0]['path']);
        $this->assertStringStartsWith("M{$a['x']} {$a['y']}H", $map['lines'][1]['path']);
        $this->assertStringStartsWith("M{$b['x']} {$b['y']}H", $map['lines'][2]['path']);
    }

    public function test_two_positions_in_turn_on_a_line_are_not_joined_by_years_that_never_were(): void
    {
        $map = $this->draw(['x' => '2010-01 2011-06', 'a' => '2011-01 2012-01', 'b' => '2012-01 2013-01', 'y' => '2013-01 2014-06', 'c' => '2014-01']);
        [$x, , , $y] = $map['stations'];
        $this->assertSame([0, 1, 1], array_column($map['lines'], 'line'));

        // The first one is over before the second one leaves the main line.
        preg_match('/H(\d+)$/', $map['lines'][1]['path'], $end);
        $this->assertStringStartsWith("M{$x['x']} {$x['y']}H", $map['lines'][1]['path']);
        $this->assertMatchesRegularExpression("/L\d+ {$y['y']}H\d+$/", $map['lines'][2]['path']);
        preg_match('/^M(\d+) /', $map['lines'][2]['path'], $start);
        $this->assertLessThan((int) $start[1], (int) $end[1]);
    }

    public function test_every_text_clears_its_station_and_stays_inside_the_map(): void
    {
        $long = 'aaaaaaaaaa bbbbbbbbbb cccccccccc';
        $position = static fn (string $slug, string $start, ?string $end): Experience => new Experience(['slug' => $slug, 'employer' => $long, 'started_at' => $start, 'ended_at' => $end]);
        $map = (new CvLineMap)->draw(collect([$position('x', '2010-01-01', null), $position('y', '2011-01-01', null), $position('a', '2012-01-01', null)]));
        $levels = array_unique(array_column($map['stations'], 'y'));
        $this->assertCount(3, $levels);

        foreach ($map['stations'] as $station) {
            $texts = [...array_column($station['label'], 'y'), $station['years_y']];
            $this->assertCount(4, $texts);

            foreach ($texts as $index => $baseline) {
                // A line of text is 13 units high and stands on its baseline.
                $this->assertGreaterThan(13, $baseline);
                $this->assertLessThan($map['height'] - 4, $baseline);
                $this->assertGreaterThanOrEqual(13, $baseline - ($texts[$index - 1] ?? 0));

                foreach ($levels as $level) {
                    // A station is a circle of 11 units around its line.
                    $this->assertTrue($baseline < $level - 11 || $baseline - 13 > $level + 11, "{$baseline} touches the line at {$level}");
                }
            }
        }
    }

    public function test_the_map_is_no_taller_than_what_it_shows(): void
    {
        $alone = $this->draw(['a' => '2010-01 2010-12', 'b' => '2011-01']);
        $beside = $this->draw(['side' => '2009-01', 'a' => '2010-01 2010-12', 'b' => '2011-01']);

        // Under the main line when nothing hangs from it, under the last text otherwise.
        $this->assertSame($alone['stations'][0]['y'] + 30, $alone['height']);
        $this->assertSame(max(array_column($beside['stations'], 'years_y')) + 10, $beside['height']);
    }

    public function test_it_names_the_positions_held_beside_the_others_even_without_a_map(): void
    {
        $beside = static fn (array $starts): array => (new CvLineMap)->besideTheOthers(collect($starts)->map(
            static fn (string $start, string $slug): Experience => new Experience(['slug' => $slug, 'employer' => 'E', 'started_at' => $start]),
        )->values());

        $this->assertSame([], $beside([]));
        $this->assertSame([], $beside(['alone' => '2010-01-01']));
        $this->assertSame(['first', 'second'], $beside(['last' => '2012-01-01', 'first' => '2010-01-01', 'second' => '2011-01-01']));
    }

    /** @return array<string, array{string, list<string>}> */
    public static function names(): array
    {
        return [
            'short' => ['SNCF', ['SNCF']],
            'on two lines' => ['ALTER SOLUTIONS ENGINEERING', ['ALTER SOLUTIONS', 'ENGINEERING']],
            'on three lines' => ["Rectorat de l'Académie de Lille", ['Rectorat de', "l'Académie de", 'Lille']],
            'exactly as long as a line' => [str_repeat('a', CvLineMap::LONGEST_LABEL), [str_repeat('a', CvLineMap::LONGEST_LABEL)]],
            'one word longer than a line' => [str_repeat('a', CvLineMap::LONGEST_LABEL + 1), [str_repeat('a', CvLineMap::LONGEST_LABEL - 1).'…']],
            'two words exactly as long as a line' => ['éééééééé éééééééé', ['éééééééé éééééééé']],
            'accents count for one' => [str_repeat('é', CvLineMap::LONGEST_LABEL), [str_repeat('é', CvLineMap::LONGEST_LABEL)]],
            'more than three lines' => ['aaaaaaaaaa bbbbbbbbbb cccccccccc dddddddddd', ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc…']],
            'more than three, the last one full' => ['aaaaaaaaaa bbbbbbbbbb '.str_repeat('c', CvLineMap::LONGEST_LABEL).' dd', ['aaaaaaaaaa', 'bbbbbbbbbb', str_repeat('c', CvLineMap::LONGEST_LABEL - 1).'…']],
            'spaces in excess' => ['  Groupe   Vantarel ', ['Groupe Vantarel']],
        ];
    }

    /** @param list<string> $expected */
    #[DataProvider('names')]
    public function test_a_name_is_cut_between_its_words(string $employer, array $expected): void
    {
        $map = (new CvLineMap)->draw(collect([
            new Experience(['slug' => 'named', 'employer' => $employer, 'started_at' => '2010-01-01', 'ended_at' => '2011-01-31']),
            new Experience(['slug' => 'next', 'employer' => 'Next', 'started_at' => '2012-01-01']),
        ]));

        $this->assertSame($expected, array_column($map['stations'][0]['label'], 'text'));
    }
}
