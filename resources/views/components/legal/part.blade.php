{{-- One of the two parts of the legal page: a console panel in Sprawl, where a text this long sits on an
     opaque screen, never on the snow. The id is on the heading: a part has no end of its own to leave. --}}
@props(['id'])
<section aria-labelledby="{{ $id }}" class="console-panel">
    <h2 id="{{ $id }}" class="mb-10 scroll-mt-24 font-display text-2xl font-bold tracking-tight text-base-content md:text-3xl">{{ __("legal.{$id}_heading") }}</h2>
    <div class="space-y-12">{{ $slot }}</div>
</section>
