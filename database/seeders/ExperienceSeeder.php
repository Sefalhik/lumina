<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Experience;
use App\Services\Content\SeedFile;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Creates the positions of the CV that are not in the database yet, from
 * database/data/experiences.php (LUMN-138).
 *
 * Every deployment runs it. A position is recognised by its slug, and one that exists is left as it
 * is, whatever the file says: publishing a correction is the admin form's job. The other side of that
 * rule is that a position deleted in the administration comes back while the file still holds it.
 *
 * All or nothing: a file that fails halfway would leave a career with holes in it.
 */
class ExperienceSeeder extends Seeder
{
    public function run(): void
    {
        /** @var list<array{slug: string, ...}> $positions */
        $positions = SeedFile::experiences()->read();

        $created = DB::transaction(function () use ($positions): int {
            $known = Experience::pluck('slug')->all();
            $absent = array_filter($positions, static fn (array $position): bool => ! in_array($position['slug'], $known, true));

            foreach ($absent as $position) {
                $this->create($position);
            }

            return count($absent);
        });

        $kept = count($positions) - $created;
        $this->command?->info("ExperienceSeeder: {$created} created, {$kept} left as they are.");

        // A deployment's console output is usually discarded: this line is what says, afterwards,
        // whether production received its CV or kept the one it had.
        Log::info('CV timeline seeded', [
            'service' => self::class,
            'method' => __FUNCTION__,
            'step' => $created > 0 ? 'seeded' : 'skipped_existing',
            'created' => $created,
            'kept' => $kept,
        ]);
    }

    /** @param array<string, mixed> $position */
    private function create(array $position): void
    {
        $experience = new Experience;

        foreach ($position as $field => $value) {
            is_array($value)
                ? $experience->setTranslations($field, $value)
                : $experience->setAttribute($field, $value);
        }

        $experience->save();
    }
}
