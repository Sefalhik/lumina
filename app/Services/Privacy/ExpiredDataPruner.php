<?php

declare(strict_types=1);

namespace App\Services\Privacy;

use Carbon\CarbonImmutable;
use DirectoryIterator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Deletes a visitor's traces once the time the legal page announces is up (LUMN-123), where nothing else
 * does: the framework counts log files and not days, and never looks at an expired cache row again. The
 * sessions need nothing: Laravel sweeps them itself. See docs/privacy.md.
 */
class ExpiredDataPruner
{
    public function prune(CarbonImmutable $now): void
    {
        // The logs last: a directory that cannot be read throws, and must not keep the addresses of the cache.
        $this->pruneCache($now);
        $this->pruneLogs($now);
    }

    /**
     * The files of the `daily` channel, by the date in their name. Monolog keeps the last N files: on a
     * site that logs little, that is months.
     */
    private function pruneLogs(CarbonImmutable $now): void
    {
        $path = config()->string('logging.channels.daily.path');
        $lastExpired = $now->subDays(config()->integer('logging.channels.daily.days'))->toDateString();
        $dated = '/\A'.preg_quote(pathinfo($path, PATHINFO_FILENAME), '/').'-(\d{4}-\d{2}-\d{2})\.log\z/';

        if (! is_dir(dirname($path))) {
            return;
        }

        foreach (new DirectoryIterator(dirname($path)) as $entry) {
            $name = $entry->getFilename();
            $file = $entry->getPathname();

            // Dates written year first: their order is the order of the text.
            if (preg_match($dated, $name, $match) !== 1 || $match[1] > $lastExpired) {
                continue;
            }

            // Another visit may have deleted it meanwhile, and a directory of that name is no log: neither
            // is worth a line.
            if (! @unlink($file) && is_file($file)) {
                Log::warning('Expired log file could not be deleted', [
                    'service' => self::class,
                    'method' => __FUNCTION__,
                    'step' => 'delete_log',
                    'file' => $name,
                ]);
            }
        }
    }

    /**
     * The rows of the database cache past their expiry. The count of failed logins has the visitor's address
     * in its key, and Laravel deletes such a row only when the same key is read again.
     */
    private function pruneCache(CarbonImmutable $now): void
    {
        $store = config('cache.stores.'.config()->string('cache.default'));

        if (! is_array($store) || ($store['driver'] ?? null) !== 'database') {
            return;
        }

        DB::connection($store['connection'])->table($store['table'])->where('expiration', '<=', $now->getTimestamp())->delete();
    }
}
