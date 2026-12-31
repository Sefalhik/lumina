<?php

declare(strict_types=1);

namespace Tests\Support\Documentation;

use InvalidArgumentException;

/**
 * Where a secret of the project is born, as pure functions (LUMN-169): `.env.example`, a workflow, a key a document has
 * made. Each takes a text and names the secrets in it. What it cannot read, it refuses: passed over, a secret would be
 * missing from the procedure that replaces them, and nobody would know.
 *
 * Proven on fixed input by Tests\Unit\Documentation\SecretSourcesTest.
 */
final readonly class SecretSources
{
    /** What the name of a variable says when its value opens something. Too wide rather than too narrow. */
    private const string CREDENTIAL = '/PASS|SECRET|TOKEN|DSN|CREDENTIAL|WEBHOOK|(?:^|_)KEY(?:_|$)|(?:DB|DATABASE|REDIS|MAIL|MAILER)_URL$/';

    /** GitHub makes it for each run and forgets it with it. */
    private const string MADE_BY_GITHUB = 'GITHUB_TOKEN';

    /**
     * The variables of an example of `.env`, with their values.
     *
     * @return array<string, string>
     *
     * @throws InvalidArgumentException on a line that is neither a variable, nor a comment, nor blank
     */
    public function variables(string $envExample): array
    {
        $variables = [];
        foreach (preg_split('/\R/', $envExample) ?: [] as $line) {
            if (trim($line) === '' || str_starts_with(ltrim($line), '#')) {
                continue;
            }
            if (preg_match('/^([A-Z][A-Z0-9_]*)=(.*)$/', $line, $variable) !== 1) {
                throw new InvalidArgumentException("Not a variable this check can read: \"{$line}\".");
            }
            $variables[$variable[1]] = trim($variable[2], " \t\"'");
        }

        return $variables;
    }

    /**
     * Those of the variables that open something, with their values.
     *
     * @return array<string, string>
     *
     * @throws InvalidArgumentException
     */
    public function credentials(string $envExample): array
    {
        return array_filter(
            $this->variables($envExample),
            static fn (string $variable): bool => preg_match(self::CREDENTIAL, $variable) === 1,
            ARRAY_FILTER_USE_KEY,
        );
    }

    /**
     * The secrets a workflow asks GitHub for.
     *
     * @return list<string>
     *
     * @throws InvalidArgumentException on a use that names none: `secrets: inherit`, `toJSON(secrets)`, a computed name
     */
    public function inWorkflow(string $workflow): array
    {
        $code = (string) preg_replace('/^\s*#.*$/m', '', $workflow);
        preg_match_all('/(?<![\w.-])secrets(?![\w-])(?:\.(\w+)|\[\s*([\'"])(\w+)\2\s*\])?/', $code, $uses, PREG_SET_ORDER);

        $secrets = [];
        foreach ($uses as $use) {
            $secrets[] = $use[3] ?? $use[1] ?? throw new InvalidArgumentException('A workflow uses its secrets without naming one.');
        }

        return array_values(array_unique(array_diff($secrets, [self::MADE_BY_GITHUB])));
    }

    /**
     * The keys a document has made, by the name of their file.
     *
     * @return list<string>
     *
     * @throws InvalidArgumentException on a key made without a file: it would take the name of a person's own
     */
    public function keysMadeIn(string $markdown): array
    {
        $commands = (string) preg_replace('/\\\\\R\s*/', ' ', $markdown);
        preg_match_all('/ssh-keygen\b[^\n`]*/', $commands, $calls);

        $keys = [];
        foreach ($calls[0] as $call) {
            if (preg_match('/\s-t\s/', $call) !== 1) {
                continue;
            }
            if (preg_match('/\s-f\s+(["\']?)(\S+?)\1(?:\s|$)/', $call, $file) !== 1) {
                throw new InvalidArgumentException("A key is made without naming its file: \"{$call}\".");
            }
            $keys[] = basename($file[2]);
        }

        return array_values(array_unique($keys));
    }
}
