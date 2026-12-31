{{-- Every error page of the site (LUMN-105): resources/views/errors/ only names the statuses.

     It leans on nothing that may be what just broke: no query, no session, no Vue island, and not the message
     of the exception, which can hold a path or a query. What it shows comes from the layouts.error view
     composer. If this page fails too — no compiled styles, say — Laravel falls back on a bare one.

     It moves for three seconds, then freezes, like a signal just lost: anything longer needs the motion switch
     (WCAG 2.2.2), and the switch is an island. See resources/css/scss/_errors.scss. --}}
<!DOCTYPE html>
<html lang="{{ $errorLocale }}" data-theme="{{ config('themes.default') }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $errorStatus }} — {{ $errorTitle }} — cardascia-it</title>

    <link rel="icon" id="favicon" type="image/svg+xml" href="{{ config('themes.default_favicon') }}">

    @include('layouts.partials.restore-preferences')

    <meta property="csp-nonce" nonce="{{ Vite::cspNonce() }}">
    @vite(['resources/css/app.css', 'resources/css/scss/main.scss'])
</head>
<body class="error-page min-h-screen bg-base-100 text-base-content font-mono flex items-center justify-center p-4">

    <div class="scanlines" aria-hidden="true"></div>
    <div class="rain-overlay" aria-hidden="true"></div>

    <main class="w-full max-w-xl border border-primary/30 bg-base-200 p-8 text-center">
        <p class="font-display text-primary text-7xl md:text-8xl mb-4">
            <span class="error-code glitch glow-primary inline-block" data-text="{{ $errorStatus }}">{{ $errorStatus }}</span>
        </p>

        {{-- One line of each theme's world, its own only: decoration, and untranslated like a sign. --}}
        <p class="error-signal text-xs tracking-[0.3em] uppercase text-base-content/70 mb-8"
           aria-hidden="true" data-a11y-role="decorative"></p>

        <h1 lang="en" class="font-display text-xl md:text-2xl tracking-widest uppercase mb-4"><x-said :text="$errorTitle"/></h1>
        <p class="font-body text-base-content/70 leading-relaxed mb-8">{{ $errorText }}</p>

        <a href="{{ route('home', ['lang' => $errorLocale]) }}"
           class="btn btn-primary glow-box font-display tracking-widest uppercase text-sm">
            <x-said :text="$errorHome"/>
        </a>
    </main>
</body>
</html>
