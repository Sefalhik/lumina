@extends('layouts.app')

@section('title', __('home.title'))
@section('meta_description', $content?->getTranslation('meta_description', app()->getLocale(), true) ?? '')

@section('content')

{{-- Hero --}}
<section class="container mx-auto px-4 pt-24 pb-16 min-h-[80vh] flex flex-col justify-center">
    {{-- console-panel: in Sprawl, the text sits on a console screen and the snow is the sky around
         it (LUMN-103, option A of 2026-11-12). The other themes do not style the class. --}}
    <div class="max-w-3xl console-panel console-panel-hero">

        <p class="text-secondary text-sm tracking-[0.3em] uppercase mb-6 font-pixel">
            <x-decor class="text-primary opacity-60">//</x-decor>
            <span class="cursor-blink"> {{ $content?->getTranslation('tagline', app()->getLocale(), true) ?? __('home.fallback_tagline') }}</span>
        </p>

        <h1 class="font-display text-5xl md:text-7xl font-bold tracking-tight mb-6 leading-tight">
            <span class="text-base-content block glitch-jitter">Laurent</span>
            <span class="text-primary neon-pulse block wrap-anywhere glitch" data-text="Bernard-Cardascia">Bernard-Cardascia</span>
        </h1>

        <h2 class="font-display text-base md:text-xl text-primary neon-pulse-slow tracking-widest uppercase mb-10">
            {{-- Each // of the text is drawn, and said as a pause (LUMN-253). --}}
            @foreach ($subtitle as $part)
            {{ $part }}@unless ($loop->last)<span class="sr-only">,</span> <x-decor>//</x-decor>@endunless
            @endforeach
        </h2>

        {{-- The hook only. The rest of the bio lives in its own section below,
             so identity, hook and call to action all fit above the fold. --}}
        @if ($prose['lead'] !== '')
        {{-- data-smoke: the smoke test compares this text across locales to prove the translations
             shipped (LUMN-49). Comparing whole pages proves nothing — the interface strings differ
             even when the biography stayed in French. --}}
        <p data-smoke="bio" class="text-base-content/70 text-base md:text-lg leading-relaxed max-w-2xl mb-12 font-body">
            {{ $prose['lead'] }}
        </p>
        @endif

        {{-- The CV first, then the profiles beside it (decision 2026-12-19). The "projects" call to action
             comes back with its page (LUMN-104): UnfinishedPagesTest forbids any link to it meanwhile. --}}
        <div id="hero-actions" class="flex flex-wrap gap-4">
            <a href="{{ route('cv') }}" class="btn btn-primary glow-box font-display tracking-widest uppercase text-sm">
                {{ __('home.cta_cv') }}
            </a>
            @if ($heroProfiles !== [])
            {{-- Same source and same rel as the footer: rel="me" is what lets Mastodon verify the site. --}}
            <div id="hero-profiles" class="contents">
                @foreach ($heroProfiles as $heroProfile)
                <a href="{{ $heroProfile['url'] }}"
                   target="_blank"
                   rel="me noopener noreferrer"
                   aria-label="{{ __('footer.social_aria', ['network' => $heroProfile['label']]) }}"
                   class="btn btn-outline btn-secondary font-display tracking-widest uppercase text-sm">
                    {{ $heroProfile['label'] }}
                </a>
                @endforeach
            </div>
            @endif
        </div>
    </div>
</section>

{{-- Divider --}}
<div class="border-t border-primary/10 mx-4"></div>

{{-- About: the rest of the bio, as real paragraphs --}}
@if ($prose['body'] !== [])
<section class="container mx-auto px-4 py-20 console-panel" aria-labelledby="about-heading">
    <h2 id="about-heading"
        class="font-display text-xs tracking-[0.4em] uppercase text-primary mb-10">
        <x-decor class="text-primary glow-primary">›</x-decor> {{ __('home.about_heading') }}
    </h2>

    <div class="max-w-2xl space-y-6">
        @foreach ($prose['body'] as $paragraph)
        <p class="text-base-content/70 text-base md:text-lg leading-relaxed font-body">
            {{ $paragraph }}
        </p>
        @endforeach
    </div>
</section>

<div class="border-t border-primary/10 mx-4"></div>
@endif

{{-- Skills snapshot --}}
<section class="container mx-auto px-4 py-20 console-panel" aria-labelledby="skills-heading">
    <h2 id="skills-heading"
        class="font-display text-xs tracking-[0.4em] uppercase text-primary mb-10">
        <x-decor class="text-primary glow-primary">›</x-decor> {{ __('home.skills_heading') }}
    </h2>

    @if ($skills !== [])
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        @foreach ($skills as $category)
        <div class="border border-primary/20 bg-base-200 p-6
                    hover:border-primary/60 hover:glow-box
                    transition-all duration-300 group">
            <p class="text-[10px] tracking-[0.3em] uppercase text-base-content/70 mb-3 font-mono">
                <x-decor>{{ $category['icon'] }}</x-decor> {{ $category['name'] }}
            </p>
            <div class="flex flex-wrap gap-2">
                @foreach ($category['techs'] as $tech)
                <span class="text-xs font-mono text-primary/80 border border-primary/20 px-2 py-0.5
                             group-hover:border-primary/40 transition-colors">
                    {{ $tech }}
                </span>
                @endforeach
            </div>
        </div>
        @endforeach
    </div>
    @else
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        @foreach ((array) __('home.fallback_skills') as $item)
        <div class="border border-primary/20 bg-base-200 p-5
                    hover:border-primary/60 hover:glow-box
                    transition-all duration-300 group cursor-default">
            <p class="text-[10px] tracking-[0.3em] uppercase text-base-content/70 mb-2">
                {{ $item['category'] }}
            </p>
            <p class="font-display text-sm text-primary group-hover:glow-primary transition-all">
                <x-decor>{{ $item['icon'] }}</x-decor> {{ $item['tech'] }}
            </p>
        </div>
        @endforeach
    </div>
    @endif
</section>

@endsection
