<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Experience;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * Applies a validated admin submission onto an Experience.
 *
 * The write counterpart of CvService. Its rules work on a model in memory and on plain values, so that
 * they are unit-tested without a database; save() is the one method that reaches it.
 */
class ExperienceService
{
    /**
     * The language the admin form edits.
     *
     * Machine translations of the other locales are produced by cms:translate
     * and must survive an edit, so a submission only ever touches this one.
     */
    public const SOURCE_LOCALE = 'fr';

    /** Lower-case words and digits, joined by single hyphens: it is made to be read in a URL. */
    public const SLUG_PATTERN = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    /** Leaves room for the year and a number, within what the admin form accepts. */
    private const int SLUG_EMPLOYER_LENGTH = 100;

    /**
     * CvService owns how a position's period reads. The admin list needs the
     * same sentence, so it borrows it rather than rebuilding it: the index view
     * used to carry its own `isCurrent() ? label : ended_at->format()` ternary,
     * which meant the rule lived in a Blade template as well as in a service.
     */
    public function __construct(private readonly CvService $cv) {}

    /**
     * Applies a submission and keeps it.
     *
     * A position without a slug gets one here. One that has a slug keeps it: it is what the position is
     * recognised by, and it outlives a corrected employer.
     *
     * @param  array<string, mixed>  $validated
     */
    public function save(Experience $experience, array $validated): void
    {
        $this->applySubmission($experience, $validated);

        if (blank($experience->getAttribute('slug'))) {
            $stem = $this->slugStem($experience);
            $experience->slug = $this->freeSlug($stem, $this->slugsStartingWith($stem, $experience));
        }

        $experience->save();
    }

    /**
     * Every slug that could stand in the way, in one query: asking slug by slug would cost one query
     * per number already taken.
     *
     * @return list<string>
     */
    private function slugsStartingWith(string $stem, Experience $except): array
    {
        return array_values(Experience::whereLike('slug', "{$stem}%", caseSensitive: true)
            // A slug emptied in the form is still the one in the database: it is not in its own way.
            ->whereKeyNot($except->getKey())
            ->pluck('slug')
            ->all());
    }

    /**
     * Writes the submitted values onto the model, without saving.
     *
     * Two rules, and both matter:
     *
     * 1. A field absent from the submission is left alone. An emptied form
     *    control reaches validated() as a present null — that is a request to
     *    clear it. A field that was never sent is not. Conflating the two lets
     *    a partial payload wipe the French prose while the machine translations
     *    of the other locales survive, a state no screen can produce or repair.
     *
     * 2. Which fields are prose and which are plain columns is read from the
     *    model rather than repeated here. Employer, dates and job_title are
     *    data — job_title in particular is what a sameAs statement
     *    cross-references with the LinkedIn profile, which is why it is not
     *    translated. Duplicating that list would let the two drift.
     *
     * @param  array<string, mixed>  $validated
     */
    public function applySubmission(Experience $experience, array $validated): Experience
    {
        foreach ($experience->getFillable() as $field) {
            if (! array_key_exists($field, $validated)) {
                continue;
            }

            if (in_array($field, $experience->translatable, true)) {
                $experience->setTranslation($field, self::SOURCE_LOCALE, (string) $validated[$field]);

                continue;
            }

            $experience->setAttribute($field, $validated[$field]);
        }

        return $experience;
    }

    /**
     * The start of a position's slug: its employer and the year it began, `sncf-2018`.
     */
    public function slugStem(Experience $experience): string
    {
        // Cut before the hyphens are trimmed: a cut can leave one at the end.
        $employer = trim(Str::substr(Str::slug($experience->employer), 0, self::SLUG_EMPLOYER_LENGTH), '-');

        // An employer written with signs alone leaves nothing to make a slug from.
        return ($employer === '' ? 'position' : $employer).'-'.$experience->started_at->format('Y');
    }

    /**
     * The stem itself, or the stem and the first number that makes it free: `sncf-2018-2`.
     *
     * @param  list<string>  $taken
     */
    public function freeSlug(string $stem, array $taken): string
    {
        $slug = $stem;

        for ($number = 2; in_array($slug, $taken, true); $number++) {
            $slug = "{$stem}-{$number}";
        }

        return $slug;
    }

    /**
     * The admin index, shaped so the view holds no logic at all.
     *
     * Returns ids rather than models on purpose — the template needs them only
     * to build edit and delete URLs, and handing it a model invites the next
     * ternary to be written in Blade again.
     *
     * @param  Collection<int, Experience>  $experiences
     * @return list<array{id: int, job_title: string, employer: string, period: string}>
     */
    public function adminRows(Collection $experiences): array
    {
        $rows = $experiences
            ->map(fn (Experience $experience): array => [
                // getKey() is typed mixed; the column is a bigint identity.
                'id' => (int) $experience->getKey(),
                'job_title' => $experience->job_title,
                'employer' => $experience->employer,
                'period' => $this->cv->period($experience),
            ])
            ->all();

        // array_values() rather than Collection::values(), for the reason
        // CvService::timeline() records: only this proves the declared list.
        return array_values($rows);
    }
}
