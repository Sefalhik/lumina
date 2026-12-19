<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Auth\AdminAccountRefused;
use App\Services\Auth\AdminAccountService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;
use Symfony\Component\Console\Exception\RuntimeException as ConsoleRuntimeException;
use Symfony\Component\Console\Question\Question;

/**
 * Creates the administrator of an environment, from what a person types (LUMN-168).
 *
 * The password is asked for, never taken from an option or from `.env`: an option stays in the history
 * of the shell, and a file keeps what it was given.
 */
#[Description('Create the administrator of this environment')]
#[Signature('admin:create')]
class AdminCreate extends Command
{
    public function handle(AdminAccountService $accounts): int
    {
        if (! $this->input->isInteractive()) {
            $this->error('This command asks for a password: run it in a terminal, without --no-interaction.');

            return self::INVALID;
        }

        try {
            // Asked first: nobody should choose a password for nothing.
            if ($accounts->exists()) {
                throw AdminAccountService::alreadyExists();
            }

            $email = trim((string) $this->ask('Email address'));
            $name = trim((string) $this->ask('Name'));
            $this->line(sprintf(' The password needs at least %d characters. It is not shown.', AdminAccountService::PASSWORD_MIN_CHARACTERS));
            $password = $this->askHidden('Password');
            if ($password !== $this->askHidden('Password, once more')) {
                throw new AdminAccountRefused('The two passwords are not the same.');
            }

            $accounts->create($email, $name, $password);
        } catch (AdminAccountRefused $e) {
            $this->error($e->getMessage().' Nothing was created.');

            return self::FAILURE;
        } catch (QueryException $e) {
            // Not the exception itself, against the rule of docs/logging-conventions.md: its message
            // carries the values of the query — here an address, a name and the digest of a password.
            Log::error('Administrator account not created — database failure', [
                'service' => self::class,
                'method' => __FUNCTION__,
                'step' => 'database',
                'sqlstate' => $e->getCode(),
            ]);
            $this->error('The database could not be used. Nothing was created.');

            return self::FAILURE;
        } catch (ConsoleRuntimeException $e) {
            // The answers stopped, or this terminal cannot hide what is typed.
            $this->error($e->getMessage().' Nothing was created.');

            return self::FAILURE;
        }

        $this->info('Administrator created.');
        $this->line(' Log in now, and enrol the second factor: until then the password alone opens the account.');
        $this->line(' '.route('login', ['lang' => config('app.locale')]));

        return self::SUCCESS;
    }

    /**
     * Not Command::secret(): on a terminal that cannot hide the answer it would show it, and it trims
     * spaces that belong to the password.
     */
    private function askHidden(string $label): string
    {
        $question = (new Question($label))->setHidden(true)->setHiddenFallback(false)->setTrimmable(false);

        // Untrimmed, the answer keeps the end of its line.
        return rtrim((string) $this->output->askQuestion($question), "\r\n");
    }
}
