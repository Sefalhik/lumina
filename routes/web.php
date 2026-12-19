<?php

use App\Http\Controllers\Admin\ExperienceController;
use App\Http\Controllers\Admin\HomepageContentController;
use App\Http\Controllers\Admin\SiteIdentityController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\LogoutController;
use App\Http\Controllers\Auth\TwoFactorController;
use App\Http\Controllers\Dashboard\AdminController;
use App\Http\Controllers\Public\CvController;
use App\Http\Controllers\Public\HomeController;
use App\Http\Controllers\Public\LegalController;
use App\Services\LocaleResolver;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Root redirect — detect preferred language from Accept-Language header
Route::get('/', fn (Request $request, LocaleResolver $resolver) => redirect()->to('/'.$resolver->resolve($request)));

// Localised routes — /{lang}/...
Route::prefix('{lang}')
    ->where(['lang' => implode('|', config('i18n.supported_locales', ['fr', 'en']))])
    ->middleware('locale')
    ->group(function () {
        // Auth
        Route::middleware('guest')->group(function () {
            Route::get('/login', [LoginController::class, 'show'])->name('login');
            Route::post('/login', [LoginController::class, 'store'])->name('login.store');
        });

        Route::post('/logout', [LogoutController::class, 'destroy'])->name('logout')->middleware('auth');

        Route::middleware('auth')->group(function () {
            Route::get('/two-factor/setup', [TwoFactorController::class, 'showSetup'])->name('two-factor.setup');
            Route::post('/two-factor/setup', [TwoFactorController::class, 'storeSetup'])->name('two-factor.setup.store');
            Route::get('/two-factor/challenge', [TwoFactorController::class, 'showChallenge'])->name('two-factor.challenge');
            Route::post('/two-factor/challenge', [TwoFactorController::class, 'verifyChallenge'])->name('two-factor.challenge.store');
        });

        // Public
        Route::get('/', [HomeController::class, 'index'])->name('home');
        Route::get('/cv', [CvController::class, 'index'])->name('cv');
        Route::get('/projects', fn () => view('projects'))->name('projects');
        Route::get('/blog', fn () => view('blog.index'))->name('blog');
        Route::get('/blog/{slug}', fn (string $slug) => view('blog.show', ['slug' => $slug]))->name('blog.show');
        Route::get('/legal', [LegalController::class, 'index'])->name('legal');

        // Admin — auth + role:admin + 2FA verified
        Route::prefix('admin')
            ->middleware(['auth', 'role:admin', 'two_factor_verified'])
            ->name('admin.')
            ->group(function () {
                Route::get('/', [AdminController::class, 'dashboard'])->name('dashboard');
                Route::get('/homepage', [HomepageContentController::class, 'edit'])->name('homepage.edit');
                Route::put('/homepage', [HomepageContentController::class, 'update'])->name('homepage.update');
                Route::get('/identity', [SiteIdentityController::class, 'edit'])->name('identity.edit');
                Route::put('/identity', [SiteIdentityController::class, 'update'])->name('identity.update');

                Route::get('/experiences', [ExperienceController::class, 'index'])->name('experiences.index');
                Route::get('/experiences/create', [ExperienceController::class, 'create'])->name('experiences.create');
                Route::post('/experiences', [ExperienceController::class, 'store'])->name('experiences.store');
                Route::get('/experiences/{experience}/edit', [ExperienceController::class, 'edit'])->name('experiences.edit');
                Route::put('/experiences/{experience}', [ExperienceController::class, 'update'])->name('experiences.update');
                Route::delete('/experiences/{experience}', [ExperienceController::class, 'destroy'])->name('experiences.destroy');
            });
    });
