<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" data-theme="{{ config('themes.default') }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    {{-- Read once, written twice: for the page and for the card of a shared link. yieldContent() is what
         @yield calls, and returns them already escaped. --}}
    @php
        $pageTitle = $__env->yieldContent('title', 'cardascia-it').' | Laurent Bernard-Cardascia';
        $pageDescription = $__env->yieldContent('meta_description') ?: 'Laurent Bernard-Cardascia — Tech Lead';
    @endphp
    <meta name="description" content="{!! $pageDescription !!}">
    <title>{!! $pageTitle !!}</title>

    {{-- SEO: canonical + hreflang. Populated by the layouts.app view composer;
         both are empty on non-public routes. See docs/seo-conventions.md --}}
    @isset($seoCanonical)
        <link rel="canonical" href="{{ $seoCanonical }}">
    @endisset
    @foreach ($seoAlternates ?? [] as $seoHreflang => $seoAlternateUrl)
        <link rel="alternate" hreflang="{{ $seoHreflang }}" href="{{ $seoAlternateUrl }}">
    @endforeach

    {{-- The card of a shared link (LUMN-101), read by networks and messaging apps. Public routes only. --}}
    @isset($seoShareCard)
        <meta property="og:type" content="website">
        <meta property="og:title" content="{!! $pageTitle !!}">
        <meta property="og:description" content="{!! $pageDescription !!}">
        <meta property="og:url" content="{{ $seoShareCard['url'] }}">
        <meta property="og:locale" content="{{ $seoShareCard['locale'] }}">
        <meta property="og:image" content="{{ $seoShareCard['image'] }}">
        <meta property="og:image:type" content="{{ $seoShareCard['type'] }}">
        <meta property="og:image:width" content="{{ $seoShareCard['width'] }}">
        <meta property="og:image:height" content="{{ $seoShareCard['height'] }}">
        <meta property="og:image:alt" content="{{ $seoShareCard['alt'] }}">
        <meta name="twitter:card" content="summary_large_image">
    @endisset

    <link rel="icon" id="favicon" type="image/svg+xml" href="{{ config('themes.default_favicon') }}">

    @include('layouts.partials.restore-preferences')

    @routes(nonce: Vite::cspNonce())
    {{-- Vite reads the CSP nonce from here for what it injects itself: styles in development,
         preloaded chunks in a build (LUMN-37). --}}
    <meta property="csp-nonce" nonce="{{ Vite::cspNonce() }}">
    @vite(['resources/css/app.css', 'resources/css/scss/main.scss', 'resources/js/app.js'])
    @stack('head')
</head>
<body class="min-h-screen bg-base-100 text-base-content font-mono">

    <x-skip-link/>

    {{-- Boot sequence island (once per session) --}}
    <div id="boot-sequence"></div>

    {{-- Sprawl's sky: the dead channel's snow, behind everything (LUMN-103). Hidden in the other
         themes; the island draws it only while it can be seen. --}}
    <div id="dead-channel"></div>

    {{-- Atmospheric overlays --}}
    <div class="scanlines" aria-hidden="true"></div>
    <div class="rain-overlay" aria-hidden="true"></div>

    <header class="navbar sticky top-0 z-50 bg-base-200/80 backdrop-blur-sm border-b border-primary/20">
        {{-- Both sides share the bar equally, and neither is ever narrower than what it holds: DaisyUI's fixed
             halves let a full one spill over its neighbour (LUMN-174). --}}
        <div class="navbar-start w-auto min-w-max flex-1">
            <a href="{{ route('home') }}" class="font-display text-primary text-xl tracking-widest hover:glow-primary transition-all">
                CARDASCIA<span class="text-secondary">::</span>IT
            </a>
        </div>

        <nav class="navbar-center hidden lg:flex" aria-label="{{ __('nav.main_label') }}">
            <ul class="menu menu-horizontal gap-1 text-sm tracking-widest uppercase">
                {{-- Projects and blog come back with their pages (LUMN-104): see
                     UnfinishedPagesTest, which forbids any link to them meanwhile. --}}
                <li><a href="{{ route('home') }}" class="hover:text-primary transition-colors">{{ __('nav.home') }}</a></li>
                <li><a href="{{ route('cv') }}" class="hover:text-primary transition-colors">{{ __('nav.cv') }}</a></li>
            </ul>
        </nav>

        <div class="navbar-end w-auto min-w-max flex-1 gap-2">
            {{-- Motion switch: every visitor can stop the animations (LUMN-11, WCAG 2.2.2). Before the
                 languages, so the keyboard reaches it without crossing 24 of them. --}}
            <div id="motion-toggle"></div>

            <x-header-menu>
                {{-- The navigation of the bar is hidden here: this one stands in for it, under the same name. --}}
                <nav class="lg:hidden" aria-label="{{ __('nav.main_label') }}">
                    <ul id="mobile-menu" class="menu w-full p-0 text-sm tracking-widest uppercase">
                        {{-- Same as the navigation above: projects and blog return with their pages. --}}
                        <li><a href="{{ route('home') }}">{{ __('nav.home') }}</a></li>
                        <li><a href="{{ route('cv') }}">{{ __('nav.cv') }}</a></li>
                        @auth
                        <li class="border-t border-primary/20 mt-1 pt-1">
                            <span class="text-base-content/60 text-[10px] px-3">⬡ {{ auth()->user()->name }}</span>
                        </li>
                        @role('admin')
                        <li>
                            <a href="{{ route('admin.dashboard', ['lang' => app()->getLocale()]) }}"
                               target="_blank" rel="noopener noreferrer"
                               class="hover:text-primary">
                                {{ __('nav.admin_panel') }}
                            </a>
                        </li>
                        @endrole
                        <li>
                            <form method="POST" action="{{ route('logout', ['lang' => app()->getLocale()]) }}">
                                @csrf
                                <button type="submit" class="hover:text-primary w-full text-left">
                                    {{ __('nav.logout') }}
                                </button>
                            </form>
                        </li>
                        @endauth
                    </ul>
                </nav>

                {{-- Vue islands --}}
                <div id="language-switcher"></div>
                <div id="theme-switcher"></div>
            </x-header-menu>

            {{-- Authenticated user menu (desktop) --}}
            @auth
            <div class="dropdown dropdown-end hidden lg:block">
                <button tabindex="0"
                        class="btn btn-ghost btn-sm font-mono text-xs tracking-wider border border-primary/20 hover:border-primary/60 gap-2">
                    ⬡ {{ auth()->user()->name }}
                </button>
                <ul tabindex="0"
                    class="dropdown-content menu bg-base-200 border border-primary/30 w-52 mt-2 text-xs tracking-wider">
                    @role('admin')
                    <li>
                        <a href="{{ route('admin.dashboard', ['lang' => app()->getLocale()]) }}"
                           target="_blank" rel="noopener noreferrer"
                           class="hover:text-primary uppercase">
                            {{ __('nav.admin_panel') }}
                        </a>
                    </li>
                    @endrole
                    <li>
                        <form method="POST" action="{{ route('logout', ['lang' => app()->getLocale()]) }}">
                            @csrf
                            <button type="submit" class="hover:text-primary uppercase w-full text-left">
                                {{ __('nav.logout') }}
                            </button>
                        </form>
                    </li>
                </ul>
            </div>
            @endauth
        </div>
    </header>

    <main id="main-content">
        @yield('content')
    </main>

    <footer class="border-t border-primary/20 mt-24 py-10">
        <div class="container mx-auto px-4 text-center">

            {{-- Contact channels. rel="me" is what lets Mastodon verify the
                 profile ↔ site link and show a green check. The name of each holds the text it shows,
                 for whoever clicks by voice (WCAG 2.5.3); its number is an ornament. --}}
            @if (! empty($siteSocialLinks ?? []) || ! empty($siteEmail))
            <nav class="mb-7 flex flex-wrap items-center justify-center gap-3 font-mono text-[11px] tracking-[0.2em] uppercase"
                 aria-label="{{ __('footer.contact_label') }}">
                @foreach ($siteSocialLinks ?? [] as $siteIndex => $siteLink)
                <a href="{{ $siteLink['url'] }}"
                   target="_blank"
                   rel="me noopener noreferrer"
                   class="fn-item inline-flex items-stretch bg-base-200/40 text-base-content/70 transition-colors duration-300 hover:text-primary">
                    <span class="fn-key px-1.5 py-1 font-bold" aria-hidden="true">{{ str_pad((string) ($siteIndex + 1), 2, '0', STR_PAD_LEFT) }}</span>
                    <span class="glitch-hover px-2.5 py-1" data-text="{{ $siteLink['label'] }}" aria-hidden="true">{{ $siteLink['label'] }}</span>
                    <span class="sr-only">{{ __('footer.social_aria', ['network' => $siteLink['label']]) }}</span>
                </a>
                @endforeach

                @if (! empty($siteEmail))
                <a href="mailto:{{ $siteEmail }}"
                   class="fn-item inline-flex items-stretch bg-base-200/40 text-base-content/70 transition-colors duration-300 hover:text-primary">
                    <span class="fn-key px-1.5 py-1 font-bold" aria-hidden="true">{{ str_pad((string) (count($siteSocialLinks ?? []) + 1), 2, '0', STR_PAD_LEFT) }}</span>
                    <span class="glitch-hover px-2.5 py-1" data-text="{{ __('footer.contact_label') }}">{{ __('footer.contact_label') }}</span>
                    <span class="sr-only">, {{ __('footer.email_aria', ['email' => $siteEmail]) }}</span>
                </a>
                @endif
            </nav>
            @endif

            <p class="font-mono text-sm tracking-widest text-base-content/70">
                &copy; {{ date('Y') }}@if (! empty($siteName)) {{ $siteName }}@endif
                @if (! empty($siteJobTitle))
                <span class="text-primary/70" aria-hidden="true">::</span> <span class="text-base-content/70">{{ $siteJobTitle }}</span>
                @endif
                <span class="text-primary/70" aria-hidden="true">::</span> <span class="text-primary">cardascia-it.org</span>
            </p>

            @include('layouts.partials.legal-link', ['legalLinkClass' => 'mt-4'])
        </div>
    </footer>

    @stack('scripts')
</body>
</html>
