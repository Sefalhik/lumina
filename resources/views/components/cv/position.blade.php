{{-- A position: what it was, its story, and its achievements apart. Opaque in every theme, so that no text
     stands on Sprawl's snow. CvService has cut the prose: nothing is decided here.
     The title is in English on every page, and says so to a screen reader (WCAG 3.1.2). --}}
@props(['item'])
<article id="{{ $item['slug'] }}" aria-labelledby="{{ $item['slug'] }}-title" class="cv-position">
    <header class="cv-position-head">
        <div class="min-w-0">
            <h3 id="{{ $item['slug'] }}-title" lang="en" class="font-display text-xl leading-tight tracking-wide text-primary md:text-2xl">{{ $item['job_title'] }}</h3>
            <p class="mt-2 font-mono text-sm text-base-content/85">
                <x-said :text="$item['workplace']['drawn']" :as="$item['workplace']['said']" name :capitals="false"/>
            </p>
        </div>
        <div class="font-mono">
            <p class="font-bold text-base-content">{{ $item['period'] }}</p>
            <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/75">
                @if ($item['duration'])
                <span>{{ $item['duration'] }}</span>
                @endif
                @if ($item['is_current'])
                <span class="border border-primary/40 px-2 py-0.5 text-xs uppercase tracking-widest text-primary"><x-said :text="__('cv.current_badge')"/></span>
                @endif
            </p>
        </div>
    </header>

    @if ($item['paragraphs'] || $item['achievements'])
    <div class="cv-position-body">
        @if ($item['paragraphs'])
        <div class="cv-story">
            @if ($item['hook'])
            <p class="cv-hook">{{ $item['hook'] }}</p>
            @endif
            @foreach ($item['paragraphs'] as $paragraph)
            <p class="whitespace-pre-line">{{ $paragraph }}</p>
            @endforeach
        </div>
        @endif

        @if ($item['achievements'])
        <div class="cv-facts">
            <h4 class="mb-4 font-mono text-xs font-bold uppercase tracking-[0.22em] text-primary"><x-said :text="__('cv.achievements_label')"/></h4>
            <ul class="space-y-3">
                @foreach ($item['achievements'] as $achievement)
                <li class="cv-fact"><x-said :text="$achievement" :capitals="false"/></li>
                @endforeach
            </ul>
        </div>
        @endif
    </div>
    @endif
</article>
