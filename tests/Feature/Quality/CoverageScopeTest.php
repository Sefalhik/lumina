<?php

declare(strict_types=1);

namespace Tests\Feature\Quality;

use Illuminate\Support\Facades\File;
use Tests\TestCase;

/**
 * The coverage figure is about the whole of `app/` (LUMN-248). Until then it left out the controllers,
 * the models and the providers: they were covered, and the day they stopped being so, nothing would
 * have said it.
 */
class CoverageScopeTest extends TestCase
{
    public function test_the_whole_of_app_is_measured_and_nothing_is_excluded(): void
    {
        $source = simplexml_load_file(base_path('phpunit.xml'))->source;

        $this->assertSame(['app'], array_map(strval(...), $source->xpath('include/*')));
        $this->assertSame([], array_map(strval(...), $source->xpath('exclude/*')));
    }

    public function test_no_line_of_app_asks_not_to_be_measured(): void
    {
        $ignoring = collect(File::allFiles(app_path()))
            ->filter(static fn ($file): bool => stripos($file->getContents(), 'codeCoverageIgnore') !== false)
            ->map(static fn ($file): string => $file->getRelativePathname());

        $this->assertSame([], $ignoring->values()->all());
    }
}
