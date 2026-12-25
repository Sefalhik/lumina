<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Experience;
use Illuminate\Support\Collection;

/**
 * Draws a career as the map of a railway line (LUMN-175): a station per position, evenly spaced, and a
 * line of its own for what was held beside the rest.
 *
 * It computes and renders nothing: the view turns these numbers into SVG attributes. No query, no
 * request, no clock — the same positions always give the same map.
 *
 * @phpstan-type Position array{slug: string, employer: string, start: string, end: string|null, is_current: bool}
 */
final class CvLineMap
{
    /** Past that many stations, the names are too small to read, and the page keeps its upright line alone. */
    public const int MOST_STATIONS = 9;

    /** Between two stations, in the units of the drawing: pixels, on a wide screen. */
    public const int STEP = 145;

    /** What a line keeps clear of the right edge, for the arrow of one that goes on. */
    public const int TAIL = 18;

    /** In characters: what fits between two stations, in the font the three themes share. */
    public const int LONGEST_LABEL = 17;

    private const int MOST_LABEL_LINES = 3;

    private const int MARGIN = 75;

    /** Three lines of name and one of years stand above the main line, and below each of the others. */
    private const int MAIN_LINE_Y = 92;

    private const int LINE_GAP = 125;

    private const int MARGIN_BELOW = 30;

    private const int TEXT_HEIGHT = 17;

    /** What a text needs under its baseline. */
    private const int DESCENT = 10;

    /** From a station to the text nearest to it: its years above, the first line of its name below. */
    private const int ABOVE = 24;

    private const int BELOW = 36;

    /** How far from its station a line leaves the one it comes from, and reaches its own level. */
    private const int TURN = 30;

    /**
     * @param  Collection<int, Experience>  $experiences  in any order
     * @return array{
     *     width: int,
     *     height: int,
     *     lines: list<array{line: int, path: string, arrow: string|null}>,
     *     stations: list<array{slug: string, label: list<array{text: string, y: int}>, years: string, years_y: int, is_current: bool, line: int, x: int, y: int}>,
     * }|null null when there is nothing to draw, or too much to read
     */
    public function draw(Collection $experiences): ?array
    {
        if ($experiences->count() < 2 || $experiences->count() > self::MOST_STATIONS) {
            return null;
        }

        $positions = $this->inOrder($experiences);
        $lines = $this->lineOfEach($positions);
        $stations = [];

        foreach ($positions as $index => $position) {
            $y = $this->y($lines[$index]);
            $label = $this->label($position['employer']);
            // Above the main line, its last text just over the station; below every other one.
            $top = $lines[$index] === 0
                ? $y - self::ABOVE - count($label) * self::TEXT_HEIGHT
                : $y + self::BELOW;

            $stations[] = [
                'slug' => $position['slug'],
                'label' => array_map(static fn (string $text, int $row): array => [
                    'text' => $text,
                    'y' => $top + $row * self::TEXT_HEIGHT,
                ], $label, array_keys($label)),
                'years' => $this->years($position['start'], $position['end']),
                'years_y' => $top + count($label) * self::TEXT_HEIGHT,
                'is_current' => $position['is_current'],
                'line' => $lines[$index],
                'x' => $this->x($index),
                'y' => $y,
            ];
        }

        return [
            'width' => $this->x(count($positions) - 1) + self::MARGIN + self::TAIL,
            'height' => max($this->y(0) + self::MARGIN_BELOW, ...array_map(static fn (int $y): int => $y + self::DESCENT, array_column($stations, 'years_y'))),
            'lines' => $this->lines($lines, $positions),
            'stations' => $stations,
        ];
    }

    /**
     * The positions held beside the others, for what shows a career without its map.
     *
     * @param  Collection<int, Experience>  $experiences
     * @return list<string> their slugs
     */
    public function besideTheOthers(Collection $experiences): array
    {
        $positions = $this->inOrder($experiences);

        return array_map(
            static fn (int $index): string => $positions[$index]['slug'],
            array_keys(array_filter($this->lineOfEach($positions))),
        );
    }

    /**
     * @param  Collection<int, Experience>  $experiences
     * @return list<Position> the first one started first; two of the same month as they were entered
     */
    private function inOrder(Collection $experiences): array
    {
        // Read once each: Eloquent builds a date again at every access, and this compares them in pairs.
        $positions = $experiences->map(static fn (Experience $experience): array => [
            'order' => [$experience->started_at->format('Y-m-d'), $experience->id],
            'slug' => $experience->slug,
            'employer' => $experience->employer,
            'start' => $experience->started_at->format('Y-m'),
            'end' => $experience->ended_at?->format('Y-m'),
            'is_current' => $experience->isCurrent(),
        ])->all();

        usort($positions, static fn (array $one, array $other): int => $one['order'] <=> $other['order']);

        return $positions;
    }

    /**
     * Zero for the main line, then one line per position held beside the others, shared by those that
     * followed one another there.
     *
     * @param  list<Position>  $positions  in the order they started
     * @return list<int>
     */
    private function lineOfEach(array $positions): array
    {
        $lines = [];
        $busyUntil = [];

        foreach (array_keys($positions) as $index) {
            $last = $this->lastRunAlong($index, $positions);

            if ($last === $index) {
                $lines[] = 0;

                continue;
            }

            // A line is free again once its last position has been passed by.
            $line = array_find_key($busyUntil, static fn (int $until): bool => $until < $index) ?? count($busyUntil) + 1;
            $busyUntil[$line] = $last;
            $lines[] = $line;
        }

        return $lines;
    }

    /**
     * The last position that started while this one was held — itself when none did. One that started
     * in the month this one ended followed it: a job is left and the next one taken in the same month.
     *
     * @param  list<Position>  $positions
     */
    private function lastRunAlong(int $index, array $positions): int
    {
        $end = $positions[$index]['end'];
        $last = $index;

        for ($next = $index + 1; $next < count($positions); $next++) {
            if ($end === null || $positions[$next]['start'] < $end) {
                $last = $next;
            }
        }

        return $last;
    }

    /**
     * What is drawn: the main line through all its stations, then a stretch per position held beside it.
     * Two that followed one another on a line are two stretches, with nothing between them.
     *
     * @param  list<int>  $lines  of each position
     * @param  list<Position>  $positions
     * @return list<array{line: int, path: string, arrow: string|null}>
     */
    private function lines(array $lines, array $positions): array
    {
        $main = array_keys($lines, 0, true);
        // The last position started runs along none: the main line always has a station.
        $last = count($positions) - 1;
        $tail = $this->x($last) + self::MARGIN;
        $held = $positions[$last]['is_current'];

        $drawn = [[
            'line' => 0,
            'path' => "M{$this->x($main[0])} {$this->y(0)}H".($held ? $tail : $this->x($last)),
            'arrow' => $held ? $this->arrow($tail, $this->y(0)) : null,
        ]];

        foreach (array_filter($lines) as $index => $line) {
            $held = $positions[$index]['is_current'];
            // Over: past the last position it ran along, and before the next.
            $end = $held ? $tail : $this->x($this->lastRunAlong($index, $positions)) + self::TURN;

            $drawn[] = [
                'line' => $line,
                'path' => $this->departure($line, $index, $main[0])."H{$end}",
                'arrow' => $held ? $this->arrow($tail, $this->y($line)) : null,
            ];
        }

        return $drawn;
    }

    /** What says that a line goes on: its position is still held. */
    private function arrow(int $x, int $y): string
    {
        return 'M'.($x - 11).' '.($y - 11).'l11 11l-11 11';
    }

    /** Where the stretch of a position starts: from the main line when it already ran, at its own station otherwise. */
    private function departure(int $line, int $index, int $mainBegins): string
    {
        if ($index < $mainBegins) {
            return "M{$this->x($index)} {$this->y($line)}";
        }

        $from = $this->x($index - 1);

        return "M{$from} {$this->y(0)}H".($from + self::TURN).'L'.($this->x($index) - self::TURN)." {$this->y($line)}";
    }

    private function x(int $index): int
    {
        return self::MARGIN + $index * self::STEP;
    }

    private function y(int $line): int
    {
        return self::MAIN_LINE_Y + $line * self::LINE_GAP;
    }

    /** "2018 — 2024", "2013" for a position that held within a year, "2024 —" for one still held. */
    private function years(string $start, ?string $end): string
    {
        $start = substr($start, 0, 4);
        $end = $end === null ? null : substr($end, 0, 4);

        return match ($end) {
            null => "{$start} —",
            $start => $start,
            default => "{$start} — {$end}",
        };
    }

    /**
     * An SVG does not wrap its text: the name is cut between its words, and shortened when it would
     * touch its neighbours. Its full form is in the line beside the positions.
     *
     * @return list<string>
     */
    private function label(string $name): array
    {
        $lines = [''];

        foreach (preg_split('/\s+/u', trim($name)) ?: [] as $word) {
            $current = array_key_last($lines);
            $joined = ltrim("{$lines[$current]} {$word}");

            if ($lines[$current] === '' || mb_strlen($joined) <= self::LONGEST_LABEL) {
                $lines[$current] = $joined;
            } else {
                $lines[] = $word;
            }
        }

        $kept = array_slice($lines, 0, self::MOST_LABEL_LINES);

        if (count($lines) > self::MOST_LABEL_LINES) {
            // Says that something was left out, whatever the length of the line it stands on.
            $kept[self::MOST_LABEL_LINES - 1] .= '…';
        }

        return array_values(array_map(static fn (string $line): string => mb_strlen($line) > self::LONGEST_LABEL
            ? mb_substr($line, 0, self::LONGEST_LABEL - 1).'…'
            : $line, $kept));
    }
}
