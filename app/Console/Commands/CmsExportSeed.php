<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Content\SeedContent;
use App\Services\Content\SeedExportRefused;
use App\Services\Content\SeedFile;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

/**
 * Freezes translated content back into its seed file: the homepage, or the positions of the CV.
 *
 * The third step of the content pipeline: edit French, run cms:translate
 * locally, then run this. What it writes is what a deployment will read, so
 * the API is never on the deployment path and every translated string reaches
 * production through a reviewed diff.
 */
#[Description('Export the homepage content or the CV timeline, all locales, into its versioned seed file')]
#[Signature('cms:export-seed
                            {content=homepage : What to export: homepage or experiences}
                            {--dry-run : Show what would be written without touching the file}')]
class CmsExportSeed extends Command
{
    public function handle(SeedContent $contents): int
    {
        $content = $this->argument('content');

        try {
            [$file, $data] = match ($content) {
                'homepage' => [SeedFile::homepage(), $contents->homepage()],
                'experiences' => [SeedFile::experiences(), $contents->experiences()],
                default => throw new SeedExportRefused('Nothing to export under that name: homepage or experiences.', 'unknown_content'),
            };
        } catch (SeedExportRefused $refusal) {
            $this->error($refusal->getMessage());
            Log::error('Seed export refused', [
                'service' => self::class,
                'method' => __FUNCTION__,
                'step' => $refusal->step,
                ...$refusal->context,
            ]);

            return self::FAILURE;
        }

        $this->line(sprintf('  <fg=green>%s</> — %d entries', $content, count($data)));

        if ($this->option('dry-run')) {
            $this->info("Dry run — {$file->path} left untouched.");

            return self::SUCCESS;
        }

        $file->write($data);

        Log::info('Seed data exported', [
            'service' => self::class,
            'method' => __FUNCTION__,
            'step' => 'written',
            'content' => $content,
            'entries' => count($data),
        ]);

        $this->info("Written: {$file->path}");

        return self::SUCCESS;
    }
}
