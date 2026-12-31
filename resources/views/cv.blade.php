@extends('layouts.app')

{{-- In full: a title has one text, for the tab and for the ear, and « CV » is heard « chevaux » (LUMN-254). --}}
@section('title', __('cv.subtitle'))
@section('meta_description', __('cv.meta_description'))

{{-- The career as the map of a railway line (LUMN-175). CvService shapes the positions and CvLineMap places
     the stations: nothing is decided here. See docs/cv-timeline.md. --}}

@section('content')

<div class="container mx-auto px-4 pt-12 pb-12 md:pt-16">

    <header class="cv-panel">
        <p class="mb-4 font-mono text-sm uppercase tracking-[0.3em] text-base-content/70">
            <x-decor class="text-primary">//</x-decor> <x-said :text="__('cv.subtitle')"/>
        </p>
        {{-- Smaller on the narrowest phones: "Yrkesbakgrund" is one word, and left its frame at 320 pixels. Cut when
             the visitor spreads the letters (WCAG 1.4.12). --}}
        <h1 class="font-display text-4xl max-[400px]:text-[9vw] font-bold tracking-tight text-base-content [overflow-wrap:anywhere] md:text-6xl">{{ __('cv.heading') }}</h1>
        @if ($timeline === [])
        <p class="mt-8 font-mono text-sm text-base-content/70">{{ __('cv.empty') }}</p>
        @endif
        @if ($map)
        {{-- Under `xl` its names would be too small to read: the upright line is the map there. --}}
        <x-cv.map :map="$map" class="mt-8 hidden xl:block" />
        @endif
    </header>

    @if ($timeline !== [])
    <div class="mt-10 gap-10 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">

        <nav data-section-spy aria-labelledby="cv-stops"
             class="cv-panel cv-panel-narrow mb-10 lg:sticky lg:top-24 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto">
            <p id="cv-stops" class="mb-4 font-mono text-xs uppercase tracking-[0.3em] text-base-content/70"><x-said :text="__('cv.stops_label')"/></p>
            <ol class="cv-stops">
                @foreach ($timeline as $item)
                <li><x-cv.stop :item="$item" /></li>
                @endforeach
            </ol>
        </nav>

        <section aria-labelledby="experience-heading" class="min-w-0">
            <h2 id="experience-heading" class="sr-only">{{ __('cv.experience_heading') }}</h2>
            <ol class="space-y-10">
                @foreach ($timeline as $item)
                <li><x-cv.position :item="$item" /></li>
                @endforeach
            </ol>
        </section>
    </div>
    @endif
</div>

@endsection
