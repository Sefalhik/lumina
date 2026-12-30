{{-- The heading of a page of the administration: what the page is about, above its title. --}}
@props(['kicker', 'heading', 'tone' => 'text-secondary'])
<div class="mb-10">
    <p class="{{ $tone }} text-xs tracking-[0.3em] uppercase mb-3 font-mono">
        <x-decor class="text-primary opacity-60">//</x-decor> {{ $kicker }}
    </p>
    <h1 class="font-display text-3xl font-bold tracking-wider neon-pulse">
        {{ $heading }}
    </h1>
</div>
