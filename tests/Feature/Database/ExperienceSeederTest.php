<?php

declare(strict_types=1);

namespace Tests\Feature\Database;

use App\Models\Experience;
use App\Services\Content\SeedFile;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\ExperienceSeeder;
use Database\Seeders\HomepageContentSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\AssertsLogs;
use Tests\Concerns\UsesTemporaryDatabasePath;
use Tests\TestCase;

/**
 * What every deployment does to the CV (LUMN-138): it adds the positions that are missing, and never
 * touches one that is there.
 */
class ExperienceSeederTest extends TestCase
{
    use AssertsLogs;
    use RefreshDatabase;
    use UsesTemporaryDatabasePath;

    /** @param array<string, mixed> ...$positions */
    private function deployWith(array ...$positions): void
    {
        SeedFile::experiences()->write(array_map(static fn (array $position): array => $position + [
            'employer' => 'Groupe Vantarel',
            'job_title' => 'Principal Engineer',
            'location' => null,
            'started_at' => '2024-04-01',
            'ended_at' => null,
            'description' => ['de' => 'Werkstatt', 'fr' => 'Atelier'],
            'achievements' => [],
        ], array_values($positions)));

        $this->seed(ExperienceSeeder::class);
    }

    public function test_a_missing_position_is_created_in_every_locale_of_the_file(): void
    {
        Http::fake();

        $this->deployWith(['slug' => 'vantarel-2024']);

        $experience = Experience::sole();
        $this->assertSame('vantarel-2024', $experience->slug);
        $this->assertSame('2024-04-01', $experience->started_at->format('Y-m-d'));
        $this->assertTrue($experience->isCurrent());
        $this->assertSame(['de' => 'Werkstatt', 'fr' => 'Atelier'], $experience->getTranslations('description'));
        $this->assertSame([], $experience->getTranslations('achievements'));
        Http::assertNothingSent();
    }

    public function test_a_position_edited_in_the_administration_is_left_as_it_is_while_a_new_one_arrives(): void
    {
        $this->deployWith(['slug' => 'vantarel-2024']);
        $edited = Experience::sole();
        $edited->setTranslation('description', 'fr', 'Corrigé en ligne')->setAttribute('job_title', 'Staff Engineer')->save();

        $this->deployWith(['slug' => 'vantarel-2024', 'employer' => 'Ancien nom'], ['slug' => 'autre-2020', 'started_at' => '2020-01-01']);

        $this->assertSame(['vantarel-2024', 'autre-2020'], Experience::orderBy('id')->pluck('slug')->all());
        $this->assertSame($edited->refresh()->getAttributes(), Experience::where('slug', 'vantarel-2024')->sole()->getAttributes());
        $this->assertSame('Corrigé en ligne', $edited->getTranslation('description', 'fr'));
        $this->assertSame(['Groupe Vantarel', 'Staff Engineer'], [$edited->employer, $edited->job_title]);
    }

    public function test_a_position_deleted_online_comes_back_while_the_file_holds_it(): void
    {
        // Known and documented (docs/cv-timeline.md): the file is where a position is removed for good.
        $this->deployWith(['slug' => 'vantarel-2024']);
        Experience::sole()->delete();

        $this->deployWith(['slug' => 'vantarel-2024']);
        $this->assertSame(1, Experience::count());

        Experience::sole()->delete();
        $this->deployWith();
        $this->assertSame(0, Experience::count());
    }

    public function test_a_file_that_fails_halfway_creates_nothing(): void
    {
        try {
            $this->deployWith(['slug' => 'vantarel-2024'], ['slug' => 'broken', 'employer' => null]);
            $this->fail('A position without an employer was accepted.');
        } catch (QueryException) {
            $this->assertSame(0, Experience::count());
        }
    }

    public function test_each_outcome_is_logged(): void
    {
        $this->spyOnLogs();

        $this->deployWith(['slug' => 'one']);
        $this->assertLogged('info', 'CV timeline seeded', ['step' => 'seeded', 'created' => 1, 'kept' => 0]);

        $this->deployWith(['slug' => 'one']);
        $this->assertLogged('info', 'CV timeline seeded', ['step' => 'skipped_existing', 'created' => 0, 'kept' => 1]);

        $this->deployWith(['slug' => 'one'], ['slug' => 'two'], ['slug' => 'three']);
        $this->assertLogged('info', 'CV timeline seeded', ['step' => 'seeded', 'created' => 2, 'kept' => 1]);
    }

    public function test_seeding_a_whole_database_brings_the_timeline_with_it(): void
    {
        copy(base_path('database/'.HomepageContentSeeder::DATA_FILE), database_path(HomepageContentSeeder::DATA_FILE));
        $this->deployWith(['slug' => 'vantarel-2024']);
        Experience::sole()->delete();

        $this->seed(DatabaseSeeder::class);

        $this->assertSame(1, Experience::count());
    }

    public function test_the_shipped_file_is_one_the_seeder_accepts(): void
    {
        $this->app->useDatabasePath(base_path('database'));

        $this->seed(ExperienceSeeder::class);

        $this->assertSame(count(SeedFile::experiences()->read()), Experience::count());
    }

    public function test_the_column_is_refused_on_a_table_that_already_holds_positions(): void
    {
        // The migration fills nothing in: it must stop a deployment rather than invent an identity.
        $migration = require base_path('database/migrations/2026_12_20_000000_add_slug_to_experiences_table.php');
        $this->deployWith(['slug' => 'vantarel-2024']);
        $migration->down();

        $this->expectException(QueryException::class);

        $migration->up();
    }
}
