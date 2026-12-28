<?php

/**
 * E2E test helpers — loaded only in non-production environments.
 *
 * These routes bypass normal authentication so Playwright tests can obtain
 * an admin session without simulating TOTP. Never deploy to production.
 */

use App\Models\Experience;
use App\Models\HomepageContent;
use App\Models\SiteIdentity;
use App\Models\User;
use App\Services\Content\SeedFile;
use App\Services\CvLineMap;
use App\Services\CvService;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Vite;
use Spatie\Permission\Models\Role;

Route::get('/e2e/admin-auth', function () {
    Role::firstOrCreate(['name' => 'admin', 'guard_name' => 'web']);

    $user = User::firstOrCreate(
        ['email' => 'e2e-admin@test.local'],
        [
            'name' => 'E2E Admin',
            'password' => Hash::make('e2e-password'),
        ],
    );

    // Assigned directly to bypass the $fillable guard.
    $user->two_factor_confirmed_at = now();
    $user->save();

    if (! $user->hasRole('admin')) {
        $user->assignRole('admin');
    }

    Auth::login($user);
    request()->session()->put('auth.two_factor_verified', true);
    request()->session()->regenerate();
    // Kept deliberately, though no longer strictly required. It was added for
    // SESSION_DRIVER=redis, which writes in StartSession::terminate() — after the
    // response is sent — so the browser could follow the redirect before the session
    // existed. The database driver writes during the request, but an explicit save
    // before a redirect the caller will immediately follow is never wrong, and it is
    // what keeps this helper independent of whichever driver the run happens to use.
    request()->session()->save();

    return redirect()->route('admin.dashboard', ['lang' => 'fr']);
})->middleware('web');

// Returns the current homepage FR content as JSON so tests can snapshot and restore it.
Route::get('/e2e/homepage-content', function () {
    $content = HomepageContent::first();

    return response()->json([
        'tagline' => $content?->getTranslation('tagline', 'fr', false) ?? '',
        'subtitle' => $content?->getTranslation('subtitle', 'fr', false) ?? '',
        'bio' => $content?->getTranslation('bio', 'fr', false) ?? '',
        'meta_description' => $content?->getTranslation('meta_description', 'fr', false) ?? '',
        'skills' => $content?->getTranslation('skills', 'fr', false) ?? '[]',
    ]);
})->middleware('web');

// Restores homepage FR content from a JSON body { tagline, subtitle, bio, meta_description }.
// The two restore routes below are called by Playwright's request fixture, which holds no CSRF
// token: under the web middleware they answered 419, and every restore the suite ran since they
// were written was refused without anyone checking (found on 2026-11-12, LUMN-111). They are
// exempted here, route by route, inside a file that only loads in local and testing.
Route::post('/e2e/homepage-content', function () {
    $data = request()->validate([
        'tagline' => ['required', 'string'],
        'subtitle' => ['required', 'string'],
        'bio' => ['required', 'string'],
        'meta_description' => ['required', 'string'],
        'skills' => ['nullable', 'string'],
    ]);
    $content = HomepageContent::firstOrNew([]);
    $content->setTranslation('tagline', 'fr', $data['tagline']);
    $content->setTranslation('subtitle', 'fr', $data['subtitle']);
    $content->setTranslation('bio', 'fr', $data['bio']);
    $content->setTranslation('meta_description', 'fr', $data['meta_description']);
    $content->setTranslation('skills', 'fr', $data['skills'] ?? '[]');
    $content->save();

    return response()->json(['ok' => true]);
})->middleware('web')->withoutMiddleware(PreventRequestForgery::class);

// What the server under test is (LUMN-106): its environment, what Telescope has recorded in its
// database — the effect, not the setting — and whether it serves the Vite dev server rather than the
// compiled build. tests/e2e/tested-build.spec.js reads it: a server started in the wrong mode is
// otherwise invisible from a browser.
Route::get('/e2e/environment', fn () => response()->json([
    'environment' => app()->environment(),
    'telescope_entries' => DB::table('telescope_entries')->count(),
    'vite_dev_server' => Vite::isRunningHot(),
]))->middleware('web');

// Returns the current site identity as JSON so tests can snapshot and restore it.
// Form-submission specs mutate this row, and it feeds the footer of every page —
// without a restore, later specs would see whatever the last submission left.
Route::get('/e2e/site-identity', function () {
    $identity = SiteIdentity::first();

    return response()->json([
        'full_name' => $identity?->full_name ?? '',
        'job_title' => $identity?->job_title ?? '',
        'contact_email' => $identity?->contact_email ?? '',
        'github_url' => $identity?->github_url ?? '',
        'linkedin_url' => $identity?->linkedin_url ?? '',
        'mastodon_url' => $identity?->mastodon_url ?? '',
    ]);
})->middleware('web');

// Restores the site identity from a JSON body. Values are written as-is,
// bypassing SiteIdentityRequest on purpose: this is a restore, not a form.
Route::post('/e2e/site-identity', function () {
    $data = request()->validate([
        'full_name' => ['nullable', 'string'],
        'job_title' => ['nullable', 'string'],
        'contact_email' => ['nullable', 'string'],
        'github_url' => ['nullable', 'string'],
        'linkedin_url' => ['nullable', 'string'],
        'mastodon_url' => ['nullable', 'string'],
    ]);

    $identity = SiteIdentity::firstOrNew([]);
    $identity->fill([
        'full_name' => $data['full_name'] ?: null,
        'job_title' => $data['job_title'] ?: null,
        'contact_email' => $data['contact_email'] ?: null,
        'github_url' => $data['github_url'] ?: null,
        'linkedin_url' => $data['linkedin_url'] ?: null,
        'mastodon_url' => $data['mastodon_url'] ?: null,
    ]);
    $identity->save();

    return response()->json(['ok' => true]);
})->middleware('web')->withoutMiddleware(PreventRequestForgery::class);

// Answers with an error, so that a browser can look at its page (LUMN-105): in the browser's language, or in the one
// the address ends with — /e2e/error/403/de.
Route::get('/e2e/error/{status}/{lang?}', function (int $status, ?string $lang = null) {
    if ($lang !== null) {
        request()->headers->set('Accept-Language', $lang);
    }

    abort($status);
})->whereNumber('status')->middleware('web');

// The CV as it ships (LUMN-146): the positions of database/data/experiences.php, on the real page, in the
// language the address ends with. Read from the file and kept in memory: this file is loaded on the
// developer's machine too, and the positions of its database are not a test's to replace.
Route::get('/e2e/shipped-cv/{lang}', function (CvService $cv, CvLineMap $map) {
    $positions = collect(SeedFile::experiences()->read())
        ->map(fn (array $position): Experience => new Experience($position));

    return view('cv', ['timeline' => $cv->timeline($positions, today()), 'map' => $map->draw($positions)]);
})->middleware('locale');
