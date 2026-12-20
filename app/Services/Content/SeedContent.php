<?php

declare(strict_types=1);

namespace App\Services\Content;

use App\Models\Contracts\TranslatableContent;
use App\Models\Experience;
use App\Models\HomepageContent;
use DateTimeInterface;

/**
 * The content of the database, shaped for the files a deployment reads — or refused, with the reason.
 *
 * It refuses more than it repairs: an incomplete export is an unusable file, and it is better found
 * here, by the developer running the command, than by a deployment.
 */
final class SeedContent
{
    /** @return array<string, array<string, string>> by field, then by locale */
    public function homepage(): array
    {
        $content = HomepageContent::first();

        if ($content === null) {
            throw new SeedExportRefused('No HomepageContent row to export. Run db:seed first, then cms:translate.', 'nothing_to_export');
        }

        $export = [];

        foreach ($content->getTranslatableAttributes() as $field) {
            $export[$field] = $this->translations($content, $field, $field);

            // Every translated column of the homepage is NOT NULL: a file missing one would fail when
            // the seeder runs it, with a constraint violation naming a column and nothing else.
            if ($export[$field] === []) {
                throw new SeedExportRefused("Field '{$field}' has no translations. Nothing was written.", 'empty_field', ['field' => $field]);
            }
        }

        return $export;
    }

    /**
     * Every position of the CV, in the order they were created. The seeder creates them in that same
     * order, which the ids then follow: two positions starting the same month are told apart by their
     * ids (Experience::scopeMostRecentFirst()), and must show in the same order everywhere.
     *
     * @return list<array<string, string|array<string, string>|null>>
     */
    public function experiences(): array
    {
        $export = [];

        foreach (Experience::orderBy('id')->get() as $experience) {
            $row = [];

            foreach ($experience->getFillable() as $field) {
                $row[$field] = $experience->isTranslatableAttribute($field)
                    ? $this->completeTranslations($experience, $field, "{$experience->slug}.{$field}")
                    : $this->plain($experience->getAttribute($field));
            }

            $export[] = $row;
        }

        if ($export === []) {
            throw new SeedExportRefused('No Experience row to export. Enter the positions first, then run cms:translate.', 'nothing_to_export');
        }

        return $export;
    }

    /**
     * Prose that is either absent, or there in every locale the site serves. Halfway, a visitor would
     * read French in the middle of a page in Latvian, and nothing would say so.
     *
     * @return array<string, string>
     */
    private function completeTranslations(TranslatableContent $record, string $field, string $label): array
    {
        $translations = $this->translations($record, $field, $label);
        $missing = array_diff($this->supportedLocales(), array_keys($translations));

        if ($translations !== [] && $missing !== []) {
            throw new SeedExportRefused(
                "Field '{$label}' is missing in ".implode(', ', $missing).'. Run cms:translate. Nothing was written.',
                'missing_locale',
                ['field' => $label],
            );
        }

        return $translations;
    }

    /**
     * Sorted, so that two exports of the same content give the same file: a diff only ever shows a
     * change of content.
     *
     * @return array<string, string>
     */
    private function translations(TranslatableContent $record, string $field, string $label): array
    {
        $translations = $record->getTranslations($field);

        // spatie accepts any key. One the site does not serve has no business in a file a deployment
        // executes, and dropping it quietly would ship a file that no longer mirrors its record.
        foreach (array_keys($translations) as $locale) {
            if (! in_array($locale, $this->supportedLocales(), true)) {
                throw new SeedExportRefused(
                    sprintf("Unsupported locale %s on field '%s'. Nothing was written.", var_export($locale, true), $label),
                    'unsupported_locale',
                    ['field' => $label],
                );
            }
        }

        ksort($translations);

        return $translations;
    }

    private function plain(mixed $value): ?string
    {
        if ($value instanceof DateTimeInterface) {
            return $value->format('Y-m-d');
        }

        return is_string($value) ? $value : null;
    }

    /** @return list<string> */
    private function supportedLocales(): array
    {
        /** @var list<string> $locales */
        $locales = config('i18n.supported_locales', []);

        return $locales;
    }
}
