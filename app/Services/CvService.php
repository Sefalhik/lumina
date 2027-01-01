<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Experience;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use MessageFormatter;

/**
 * Turns Experience records into rows the CV view can render.
 *
 * Takes a collection rather than querying: the controller owns the query, this
 * owns the shaping, and the whole thing stays unit-testable without a database
 * — the same split as SiteIdentityService.
 */
class CvService
{
    /**
     * Numeric on purpose: it is short, and the eye reads it in every language. The ear does not.
     */
    private const string PERIOD_FORMAT = 'm/Y';

    public function __construct(private readonly CvLineMap $map) {}

    /**
     * The professional timeline, most recent first.
     *
     * Sorting happens here as well as in Experience::scopeMostRecentFirst() so
     * that a caller handing over an unsorted collection still gets a correct
     * page — the view must never depend on how the records were fetched.
     *
     * @param  Collection<int, Experience>  $experiences
     * @param  CarbonInterface  $today  where a position still held stops being counted
     * @return list<array{slug: string, employer: string, job_title: string, location: string|null, workplace: TwoTexts, period: TwoTexts, duration: string|null, is_current: bool, is_beside: bool, hook: string|null, paragraphs: list<string>, achievements: list<string>}>
     */
    public function timeline(Collection $experiences, CarbonInterface $today): array
    {
        $beside = $this->map->besideTheOthers($experiences);

        // Sorted on started_at only, and that is enough: PHP 8 sorts are stable,
        // so positions starting the same month keep the order the query gave
        // them — which Experience::scopeMostRecentFirst() settles with an id
        // tie-breaker. Two places share the ordering knowledge, deliberately:
        // this sort makes the page correct whatever the caller hands over, the
        // scope makes it deterministic. Replacing this with an unstable sort
        // would silently lose the tie-breaker.
        $rows = $experiences
            ->sortByDesc(fn (Experience $experience): string => $experience->started_at->format('Y-m-d'))
            ->map(fn (Experience $experience): array => [
                'slug' => $experience->slug,
                'employer' => $experience->employer,
                'job_title' => $experience->job_title,
                'location' => $this->cleaned($experience->location),
                'workplace' => $this->workplace($experience),
                'period' => $this->period($experience),
                'duration' => $this->duration($experience, $today),
                'is_current' => $experience->isCurrent(),
                'is_beside' => in_array($experience->slug, $beside, true),
                ...$this->story($experience->getAttribute('description')),
                'achievements' => $this->achievements($experience->getAttribute('achievements')),
            ])
            ->all();

        // array_values() rather than Collection::values(): the declared return
        // type is a list, and only re-indexing here proves it to the analyser.
        return array_values($rows);
    }

    /**
     * Who the position was for and where: apart for the eye, with a pause for the ear.
     */
    private function workplace(Experience $experience): TwoTexts
    {
        $parts = array_filter([$experience->employer, $this->cleaned($experience->location)], static fn (?string $part): bool => $part !== null);

        return new TwoTexts(drawn: implode(' · ', $parts), said: implode(', ', $parts));
    }

    /**
     * Drawn "04/2024 — 09/2026", or "04/2024 — aujourd'hui" while the position is held. Said with the month in
     * words: a voice takes 11/2016 for a fraction, « onze 2016èmes » (LUMN-257).
     */
    public function period(Experience $experience): TwoTexts
    {
        return new TwoTexts(
            drawn: $this->between($experience, static fn (CarbonInterface $day): string => $day->format(self::PERIOD_FORMAT)),
            said: $this->between($experience, $this->monthInWords(...)),
        );
    }

    /** @param  callable(CarbonInterface): string  $write */
    private function between(Experience $experience, callable $write): string
    {
        $end = $experience->isCurrent() ? __('cv.period_present') : $write($experience->ended_at);

        return $write($experience->started_at).' — '.$end;
    }

    /**
     * "novembre 2016". ICU writes it, in the order and the form each language has for a month that stands alone:
     * "2016. november" in Hungarian, "październik 2016" in Polish and not its genitive.
     */
    private function monthInWords(CarbonInterface $day): string
    {
        $locale = app()->getLocale();
        $pattern = new IntlDatePatternGenerator($locale)->getBestPattern('yMMMM');

        return (string) IntlDateFormatter::formatObject($day, (string) $pattern, $locale);
    }

    /**
     * "5 ans 5 mois", the first and the last month both counted, as LinkedIn does: the two pages are read
     * side by side. Null for a position that has not started.
     *
     * ICU writes it, in every language the site speaks and with its plurals — Polish has three.
     */
    private function duration(Experience $experience, CarbonInterface $today): ?string
    {
        $start = $experience->started_at;
        $end = $experience->ended_at ?? $today;
        $months = ($end->year - $start->year) * 12 + $end->month - $start->month + 1;

        if ($months < 1) {
            return null;
        }

        $units = array_filter(['year' => intdiv($months, 12), 'month' => $months % 12]);

        return implode(' ', array_map(
            static fn (string $unit, int $count): string => (string) MessageFormatter::formatMessage(
                app()->getLocale(),
                "{0,number,::unit/{$unit} unit-width-full-name}",
                [$count],
            ),
            array_keys($units),
            $units,
        ));
    }

    /**
     * The paragraphs of a story, the first one apart when it leads to others: the page opens on it, in
     * large. Alone, it is the story.
     *
     * @return array{hook: string|null, paragraphs: list<string>}
     */
    private function story(mixed $prose): array
    {
        $paragraphs = $this->pieces($prose, '/\n\s*\n/');

        return [
            'hook' => count($paragraphs) > 1 ? array_shift($paragraphs) : null,
            'paragraphs' => $paragraphs,
        ];
    }

    /**
     * One per line, without the mark that announces it. A mark is followed by a space: the dash of
     * "-20 %" belongs to what is said.
     *
     * @return list<string>
     */
    private function achievements(mixed $prose): array
    {
        return array_values(array_filter(
            preg_replace('/^[-–—•*](?:\s+|$)/u', '', $this->pieces($prose, '/\n/')),
            static fn (string $achievement): bool => $achievement !== '',
        ));
    }

    /**
     * What the prose holds between two separators, none of it blank. A form sends Windows line endings.
     *
     * @return list<string>
     */
    private function pieces(mixed $prose, string $separator): array
    {
        $lines = str_replace("\r\n", "\n", is_string($prose) ? $prose : '');

        return array_values(array_filter(
            array_map(trim(...), preg_split($separator, $lines) ?: []),
            static fn (string $piece): bool => $piece !== '',
        ));
    }

    /**
     * Blank strings render as empty markup rather than as nothing, so they are
     * flattened to null here and the view skips them.
     */
    private function cleaned(mixed $value): ?string
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }

        return trim($value);
    }
}
