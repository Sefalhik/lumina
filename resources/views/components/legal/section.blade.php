{{-- A section of the legal page, and the place its entry of the contents leads to. --}}
@props(['id'])
<div id="{{ $id }}" class="scroll-mt-24 border-l-2 border-primary/10 pl-5 transition-colors target:border-primary md:pl-7">
    <h3 class="mb-4 font-display text-lg tracking-wide text-primary md:text-xl">{{ __("legal.{$id}_heading") }}</h3>
    {{ $slot }}
</div>
