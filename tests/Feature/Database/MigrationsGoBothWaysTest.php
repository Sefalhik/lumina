<?php

declare(strict_types=1);

namespace Tests\Feature\Database;

use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\E2eSiteIdentitySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/**
 * Every down() was written and none was ever run: a broken one would have been found the day it was
 * needed. Here each migration is applied, then undone, on PostgreSQL. Undone, it leaves the schema it
 * had found: migrating again then starts from the same place, and there is nothing more to run.
 *
 * What it does not say: that going back loses nothing. A down() that puts a dropped column back puts
 * it back empty, and the schema is the same — LUMN-52 is about refusing that change in the first place.
 *
 * PostgreSQL undoes a change of schema with the transaction RefreshDatabase opens: the tables this
 * test drops are back for the next one.
 */
class MigrationsGoBothWaysTest extends TestCase
{
    use RefreshDatabase;

    private const string JOB_TITLE_MIGRATION = '2026_09_07_000000_make_site_identity_job_title_untranslated';

    /** @return list<string> the names of the migrations, in the order they run */
    private function migrations(): array
    {
        return array_map(
            static fn (string $path): string => basename($path, '.php'),
            glob(database_path('migrations/*.php')) ?: [],
        );
    }

    /** Applies one migration alone, in a batch of its own: undoing one step undoes it and nothing else. */
    private function apply(string $migration): void
    {
        Artisan::call('migrate', ['--path' => "database/migrations/{$migration}.php"]);
    }

    /**
     * Tables, columns, indexes, constraints and comments, as PostgreSQL itself describes them; "not null"
     * is a constraint since PostgreSQL 18. Sorted: a column put back by a down() comes last in its table,
     * and that changes nothing.
     *
     * @return list<string>
     */
    private function schema(): array
    {
        return $this->describe(<<<'SQL'
            SELECT format('relation %s: persistence %s, row security %s, options %s, rights %s',
                          relname, relpersistence, relrowsecurity, reloptions, relacl) AS description
              FROM pg_class WHERE relnamespace = current_schema()::regnamespace
            UNION ALL
            SELECT format('column %s.%s %s %s%s collate %s default %s', a.attrelid::regclass, a.attname,
                          format_type(a.atttypid, a.atttypmod), a.attidentity, a.attgenerated,
                          a.attcollation::regcollation, pg_get_expr(d.adbin, d.adrelid))
              FROM pg_attribute a
              JOIN pg_class c ON c.oid = a.attrelid
              LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
             WHERE c.relnamespace = current_schema()::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
            UNION ALL
            SELECT 'index ' || indexdef FROM pg_indexes WHERE schemaname = current_schema()
            UNION ALL
            SELECT format('constraint %s on %s: %s', conname, conrelid::regclass, pg_get_constraintdef(oid))
              FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
            UNION ALL
            SELECT format('comment on %s: %s', pg_describe_object(classoid, objoid, objsubid), description)
              FROM pg_description WHERE objoid >= 16384
             ORDER BY description
            SQL);
    }

    /**
     * What schema() does not compare: a view, a function, a trigger, a type, a sequence of its own… No
     * migration creates any today. Listed by exclusion, so that a kind nobody thought of is named, not missed.
     * 16384 is the first number PostgreSQL gives to what a user creates; a dependency of kind "i" marks what
     * it creates by itself, for a table or a foreign key.
     *
     * @return list<string>
     */
    private function objectsLeftOut(): array
    {
        return $this->describe(<<<'SQL'
            SELECT DISTINCT pg_describe_object(classid, objid, 0) AS description
              FROM pg_depend o
             WHERE objid >= 16384
               AND (pg_identify_object(classid, objid, 0)).type NOT IN ('table', 'table constraint', 'default value')
               AND NOT EXISTS (SELECT 1 FROM pg_depend i WHERE (i.classid, i.objid) = (o.classid, o.objid)
                                  AND (i.deptype = 'i' OR (i.deptype = 'a' AND o.classid = 'pg_class'::regclass)))
             ORDER BY description
            SQL);
    }

    /** @return list<string> */
    private function describe(string $query): array
    {
        return array_column(DB::select($query), 'description');
    }

    /** What the site holds in production: a down() that empty tables let through can fail on these. */
    private function fillTheTables(): void
    {
        $this->seed([DatabaseSeeder::class, E2eSiteIdentitySeeder::class]);
        User::factory()->create()->assignRole(Role::create(['name' => 'admin', 'guard_name' => 'web']));
    }

    /** @return list<string|null> */
    private function jobTitles(): array
    {
        return array_values(DB::table('site_identities')->orderBy('id')->pluck('job_title')->all());
    }

    public function test_each_migration_is_undone_by_its_own_down(): void
    {
        $migrations = $this->migrations();
        $complete = $this->schema();

        Schema::dropAllTables();
        Artisan::call('migrate:install');

        $before = [];

        foreach ($migrations as $migration) {
            $before[$migration] = $this->schema();
            $this->apply($migration);
            $this->assertNotSame($before[$migration], $this->schema(), "{$migration} changes nothing this test can see.");
            $this->assertSame([], $this->objectsLeftOut(), "{$migration} creates what this test does not compare: add it to schema().");
        }

        $this->assertSame($complete, $this->schema(), 'database/migrations alone does not give the usual schema.');

        $this->fillTheTables();

        foreach (array_reverse($migrations) as $migration) {
            Artisan::call('migrate:rollback', ['--step' => 1]);
            $this->assertSame($before[$migration], $this->schema(), "The down() of {$migration} does not undo its up().");
        }
    }

    /** The one migration that converts what the rows hold: the schema alone would not show a title lost. */
    public function test_the_job_titles_survive_going_back_and_forth(): void
    {
        $titles = ['Lead développeur "full-stack" à l\'essai', '', null];
        DB::table('site_identities')->insert(array_map(static fn (?string $title): array => ['job_title' => $title], $titles));

        $migration = require database_path('migrations/'.self::JOB_TITLE_MIGRATION.'.php');

        $migration->down();
        $this->assertSame(
            [['fr' => $titles[0]], ['fr' => ''], null],
            array_map(static fn (?string $json): ?array => $json === null ? null : json_decode($json, true), $this->jobTitles()),
        );

        $migration->up();
        $this->assertSame($titles, $this->jobTitles());
    }
}
