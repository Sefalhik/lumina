<?php

declare(strict_types=1);

namespace Tests\Feature\Documentation;

use PHPUnit\Framework\AssertionFailedError;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The release age is written in four files, and nothing but this test makes them agree.
 *
 * `renovate.json5` decides what Renovate proposes — twice: for an update, and for the maintenance of
 * the lock files, which no rule by datasource reaches (LUMN-165). `.npmrc` and `composer.json` decide
 * what an install typed by hand resolves, and `docs/dependencies/release-age.md` tells a reader which
 * number is in force. No tool reads another's, so the number cannot live in one place.
 *
 * A number repeated by hand drifts without a sound: change one file and the diff looks right.
 * It already happened once. The document announced 14 days from LUMN-21 until LUMN-64 while the
 * preset applied 3, and the gap was found by reading a job log, three weeks later.
 *
 * The real `renovate.json5` only ever shows the readers one form of each setting. What they must
 * accept and refuse beyond it is pinned on fixed strings below (LUMN-149): a reformatting by
 * Renovate's own config migration once read as a removed override.
 *
 * @see docs/dependencies/release-age.md
 */
class ReleaseAgeParityTest extends TestCase
{
    public function test_renovate_and_npm_wait_the_same_number_of_days(): void
    {
        $this->assertSame(
            $this->daysInNpmrc(),
            $this->daysInRenovate($this->read('renovate.json5')),
            "The release age differs between .npmrc and renovate.json5.\n".
            "  → One of them was changed alone. Decide which number is meant, write it everywhere,\n".
            '    and in docs/dependencies/release-age.md.',
        );
    }

    public function test_the_lock_file_maintenance_waits_as_long_as_every_other_update(): void
    {
        // No rule by datasource reaches it, since it has none: without a delay of its own, 51 of the
        // 85 versions one maintenance added were under three days old (LUMN-165).
        $this->assertSame(
            $this->daysInNpmrc(),
            $this->daysInMaintenance($this->read('renovate.json5')),
            'The maintenance of the lock files does not wait as long as .npmrc says.',
        );
    }

    public function test_composer_waits_the_same_number_of_days(): void
    {
        $this->assertSame(
            $this->daysInNpmrc(),
            $this->daysInComposer($this->read('composer.json')),
            'The cooldown of composer.json does not say the number of .npmrc.',
        );
    }

    public function test_a_release_without_a_date_is_too_young_everywhere_but_in_the_maintenance(): void
    {
        // The maintenance has no date of its own, and npm and Composer hold back each version it adds.
        // Allowed at the top level, the same word would let a tag moved to malicious code through.
        $config = $this->read('renovate.json5');

        $this->assertSame(
            ['timestamp-required'],
            $this->behavioursIn($this->withoutMaintenance($config)),
        );
        $this->assertSame(['timestamp-optional'], $this->behavioursIn($this->maintenanceIn($config)));
    }

    public function test_the_document_quotes_every_setting_with_the_number_in_force(): void
    {
        $days = $this->daysInNpmrc();
        $documentation = $this->read('docs/dependencies/release-age.md');

        foreach (["`min-release-age={$days}`", "`minimumReleaseAge: '{$days} days'`", "`\"period\": \"{$days} days\"`"] as $setting) {
            $this->assertStringContainsString(
                $setting,
                $documentation,
                "docs/dependencies/release-age.md does not quote {$setting}.\n".
                '  → Its "Release age" section has to show every setting as it is configured.',
            );
        }
    }

    /**
     * The delay holds back what Renovate proposes from npm, from the GitHub Actions — and, since
     * LUMN-163, from Packagist. Composer was left out because Packagist was believed to give no
     * publication date; it gives two, and Renovate reads them (`published-time`, then `time`).
     */
    public function test_the_delay_covers_npm_the_github_actions_and_composer(): void
    {
        $this->assertSame(
            ['github-tags', 'npm', 'packagist'],
            $this->datasourcesWithTheDelay($this->read('renovate.json5')),
        );
    }

    #[DataProvider('delayedDatasourcesInEitherQuote')]
    public function test_the_delayed_datasources_are_read_in_either_quote(string $config): void
    {
        $this->assertSame(['github-tags', 'npm', 'packagist'], $this->datasourcesWithTheDelay($config));
    }

    /**
     * @return array<string, array{string}>
     */
    public static function delayedDatasourcesInEitherQuote(): array
    {
        return [
            'apostrophes' => ["            matchDatasources: ['npm', 'github-tags', 'packagist'],\n            minimumReleaseAge: '3 days',\n"],
            'double quotes, as Renovate rewrites it' => [
                "            matchDatasources: [\"npm\", \"github-tags\", \"packagist\"],\n            minimumReleaseAge: \"3 days\",\n",
            ],
        ];
    }

    #[DataProvider('rulesThatDelayNoDatasource')]
    public function test_a_rule_that_does_not_delay_a_list_of_datasources_is_refused(string $config): void
    {
        $this->expectException(AssertionFailedError::class);

        $this->datasourcesWithTheDelay($config);
    }

    /**
     * @return array<string, array{string}>
     */
    public static function rulesThatDelayNoDatasource(): array
    {
        return [
            'datasources without a delay' => ["            matchDatasources: ['npm', 'packagist'],\n            groupName: 'x',\n"],
            'commented out, so not in force' => [
                "            // matchDatasources: ['npm', 'packagist'],\n            minimumReleaseAge: '3 days',\n",
            ],
        ];
    }

    public function test_renovate_does_not_inherit_the_delay_from_npmrc(): void
    {
        // Renovate exempts security fixes from the release age; npm, reading .npmrc, would not.
        // Dropping this override brings back a fix that fails to lock without an error anywhere.
        $this->assertOverridesNpmrc($this->read('renovate.json5'));
    }

    #[DataProvider('releaseAgesInEitherQuote')]
    public function test_a_release_age_is_read_in_either_quote(string $config): void
    {
        $this->assertSame(3, $this->daysInRenovate($config));
    }

    /**
     * @return array<string, array{string}>
     */
    public static function releaseAgesInEitherQuote(): array
    {
        return [
            'apostrophes' => ["        minimumReleaseAge: '3 days',\n"],
            'double quotes, as Renovate rewrites it' => ["        minimumReleaseAge: \"3 days\",\n"],
        ];
    }

    #[DataProvider('releaseAgesThatAreNotOneDeclarationInDays')]
    public function test_a_release_age_that_is_not_one_declaration_in_days_is_refused(string $config): void
    {
        // No message to match: daysInRenovate() asserts one thing, so there is no wrong reason to
        // fail for — the mechanical pass showed such a check could never turn red (LUMN-149).
        $this->expectException(AssertionFailedError::class);

        $this->daysInRenovate($config);
    }

    /**
     * @return array<string, array{string}>
     */
    public static function releaseAgesThatAreNotOneDeclarationInDays(): array
    {
        return [
            'absent' => ["        groupName: 'npm',\n"],
            'commented out, so not in force' => ["        // minimumReleaseAge: '3 days',\n"],
            'quotes that do not match' => ["        minimumReleaseAge: '3 days\",\n"],
            'another unit' => ["        minimumReleaseAge: '72 hours',\n"],
            'declared twice, the same number' => [
                "        minimumReleaseAge: '3 days',\n        minimumReleaseAge: '3 days',\n",
            ],
            'declared twice, in either quote' => [
                "        minimumReleaseAge: '3 days',\n        minimumReleaseAge: \"14 days\",\n",
            ],
        ];
    }

    #[DataProvider('maintenancesThatDoNotDeclareOneDelay')]
    public function test_a_maintenance_that_does_not_declare_one_delay_is_refused(string $config): void
    {
        $this->expectException(AssertionFailedError::class);

        $this->daysInMaintenance($config);
    }

    /**
     * @return array<string, array{string}>
     */
    public static function maintenancesThatDoNotDeclareOneDelay(): array
    {
        $rule = "    packageRules: [\n        {\n            minimumReleaseAge: '3 days',\n        },\n    ],\n";

        return [
            // The state before LUMN-165: the delay of the rules must not be taken for its own.
            'a delay in the rules alone' => ["    lockFileMaintenance: {\n        schedule: ['* * * * 1'],\n    },\n{$rule}"],
            'a delay commented out' => ["    lockFileMaintenance: {\n        // minimumReleaseAge: '3 days',\n    },\n"],
            'two delays' => ["    lockFileMaintenance: {\n        minimumReleaseAge: '3 days',\n        minimumReleaseAge: '0 days',\n    },\n"],
            'no maintenance' => [$rule],
            'the maintenance commented out' => ["    // lockFileMaintenance: {\n        minimumReleaseAge: '3 days',\n    },\n"],
            'two maintenances, of which the last is in force' => [
                "    lockFileMaintenance: {\n        minimumReleaseAge: '3 days',\n    },\n    lockFileMaintenance: {\n    },\n",
            ],
        ];
    }

    public function test_the_delay_of_the_maintenance_is_not_taken_for_the_one_of_the_rules(): void
    {
        $this->expectException(AssertionFailedError::class);

        $this->daysInRenovate("    lockFileMaintenance: {\n        minimumReleaseAge: '3 days',\n    },\n");
    }

    #[DataProvider('cooldownsThatHoldNothingBack')]
    public function test_a_cooldown_that_holds_nothing_back_for_days_is_refused(string $json): void
    {
        $this->expectException(AssertionFailedError::class);

        $this->daysInComposer($json);
    }

    /**
     * @return array<string, array{string}>
     */
    public static function cooldownsThatHoldNothingBack(): array
    {
        return [
            'not JSON' => ['{'],
            'no policy' => ['{"config": {}}'],
            'a cooldown switched off' => ['{"config": {"policy": {"cooldown": false}}}'],
            'every policy switched off' => ['{"config": {"policy": false}}'],
            'no period' => ['{"config": {"policy": {"cooldown": {"audit": "report"}}}}'],
            'seconds, as a number' => ['{"config": {"policy": {"cooldown": {"period": 259200}}}}'],
            'another unit' => ['{"config": {"policy": {"cooldown": {"period": "72 hours"}}}}'],
            'words after the number' => ['{"config": {"policy": {"cooldown": {"period": "3 days or so"}}}}'],
            'words before the number' => ['{"config": {"policy": {"cooldown": {"period": "about 3 days"}}}}'],
            'a period that blocks nothing' => ['{"config": {"policy": {"cooldown": {"period": "3 days", "block": false}}}}'],
            'a cooldown outside the configuration' => ['{"policy": {"cooldown": {"period": "3 days"}}}'],
        ];
    }

    #[DataProvider('overridesInEitherQuote')]
    public function test_an_override_is_recognised_in_either_quote(string $config): void
    {
        $this->assertOverridesNpmrc($config);
    }

    /**
     * @return array<string, array{string}>
     */
    public static function overridesInEitherQuote(): array
    {
        return [
            'apostrophes' => ["    npmrc: '# ignored on purpose',\n"],
            'double quotes, as Renovate rewrites it' => ["    npmrc: \"# ignored on purpose\",\n"],
        ];
    }

    #[DataProvider('overridesThatAreMissingDoubledOrInheriting')]
    public function test_an_override_that_is_missing_doubled_or_inheriting_is_refused(string $config, string $reason): void
    {
        $this->expectException(AssertionFailedError::class);
        $this->expectExceptionMessageIsOrContains($reason);

        $this->assertOverridesNpmrc($config);
    }

    /**
     * @return array<string, array{string, string}>
     */
    public static function overridesThatAreMissingDoubledOrInheriting(): array
    {
        $once = 'override the repository .npmrc exactly once';
        $inherits = 'carries min-release-age';

        return [
            'absent' => ["    timezone: 'Europe/Paris',\n", $once],
            'commented out, so not in force' => ["    // npmrc: '# ignored on purpose',\n", $once],
            'quotes that do not match' => ["    npmrc: '# ignored on purpose\",\n", $once],
            // JSON5 keeps the last of two equal keys: a second override below the first one is the
            // one in force, and reading only the first would check the wrong value.
            'declared twice' => ["    npmrc: '# ignored',\n    npmrc: 'min-release-age=3',\n", $once],
            'the delay itself' => ["    npmrc: 'min-release-age=3',\n", $inherits],
            'the delay among other settings' => ["    npmrc: \"registry=https://example.test\\nmin-release-age=3\",\n", $inherits],
            // A reader that stops at the first apostrophe sees `it\` and lets the delay through.
            'the delay after an escaped quote' => ["    npmrc: 'it\\'s min-release-age=3',\n", $inherits],
        ];
    }

    private function assertOverridesNpmrc(string $config): void
    {
        // Either quote — JSON5 accepts both — and an escaped quote does not end the value.
        preg_match_all('/^\s*npmrc:\s*([\'"])((?:\\\\.|(?!\1).)*)\1/m', $config, $overrides);

        $this->assertCount(
            1,
            $overrides[2],
            "renovate.json5 is expected to override the repository .npmrc exactly once.\n".
            '  → Without an `npmrc` option, Renovate applies min-release-age to security fixes.',
        );
        $this->assertStringNotContainsString(
            'min-release-age',
            $overrides[2][0],
            'The npmrc override in renovate.json5 carries min-release-age, which it exists to drop.',
        );
    }

    private function daysInNpmrc(): int
    {
        $matched = preg_match('/^min-release-age=(\d+)$/m', $this->read('.npmrc'), $days);

        $this->assertSame(1, $matched, '.npmrc declares no min-release-age.');

        return (int) $days[1];
    }

    private function daysInRenovate(string $config): int
    {
        // Every declaration, not the first: a second rule with another delay — 14 days the day
        // automerge is enabled — makes "the" release age ambiguous, and this test has to be
        // rewritten on purpose rather than keep passing on the rule it happens to find.
        // Either quote, for the same reason as the npmrc override.
        // The maintenance of the lock files has its own, read by daysInMaintenance().
        return $this->onlyDelayIn($this->withoutMaintenance($config));
    }

    private function daysInMaintenance(string $config): int
    {
        return $this->onlyDelayIn($this->maintenanceIn($config));
    }

    private function onlyDelayIn(string $config): int
    {
        preg_match_all('/^\s*minimumReleaseAge:\s*([\'"])(\d+) days\1/m', $config, $declarations);

        $this->assertCount(
            1,
            $declarations[2],
            'renovate.json5 is expected to declare minimumReleaseAge exactly once, in days — and once more in lockFileMaintenance.',
        );

        return (int) $declarations[2][0];
    }

    /**
     * The `lockFileMaintenance` block of the configuration, whole. It holds no block of its own: the
     * first closing brace ends it.
     */
    private function maintenanceIn(string $config): string
    {
        $blocks = preg_match_all('/^\s*lockFileMaintenance:\s*\{[^{}]*\}/m', $config, $found);

        $this->assertSame(1, $blocks, 'renovate.json5 is expected to configure lockFileMaintenance exactly once.');

        return $found[0][0];
    }

    private function withoutMaintenance(string $config): string
    {
        return (string) preg_replace('/^\s*lockFileMaintenance:\s*\{[^{}]*\}/m', '', $config);
    }

    /**
     * @return list<string>
     */
    private function behavioursIn(string $config): array
    {
        preg_match_all('/^\s*minimumReleaseAgeBehaviour:\s*([\'"])([a-z-]+)\1/m', $config, $behaviours);

        return $behaviours[2];
    }

    private function daysInComposer(string $json): int
    {
        $period = data_get(json_decode($json, true), 'config.policy.cooldown.period');

        $this->assertIsString($period, 'composer.json declares no config.policy.cooldown.period.');
        $this->assertSame(1, preg_match('/^(\d+) days$/', $period, $days), 'The cooldown of composer.json is not a number of days.');
        // A period that blocks nothing is no delay: `block` is true unless it is written otherwise.
        $this->assertTrue(data_get(json_decode($json, true), 'config.policy.cooldown.block', true), 'The cooldown of composer.json blocks nothing.');

        return (int) $days[1];
    }

    /**
     * The datasources of the rule that sets the release age, sorted. That rule is the one whose
     * minimumReleaseAge follows its matchDatasources; a commented-out line is not in force.
     *
     * @return list<string>
     */
    private function datasourcesWithTheDelay(string $config): array
    {
        $matched = preg_match('/^\s*matchDatasources:\s*\[([^\]]*)\],\s*\n\s*minimumReleaseAge:/m', $config, $rule);

        $this->assertSame(1, $matched, 'No rule of renovate.json5 sets minimumReleaseAge on a list of datasources.');

        preg_match_all('/[\'"]([a-z-]+)[\'"]/', $rule[1], $datasources);
        $covered = $datasources[1];
        sort($covered);

        return $covered;
    }

    private function read(string $path): string
    {
        return (string) file_get_contents(base_path($path));
    }
}
