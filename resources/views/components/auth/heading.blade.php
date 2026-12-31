{{-- The heading of a page that asks who is there: login, second factor. The slot: what to do, when it needs saying. --}}
@props(['kicker', 'heading'])
<div class="mb-8">
    <p class="text-secondary text-xs tracking-[0.3em] uppercase mb-3 font-mono">
        <x-decor class="text-primary opacity-60">//</x-decor> <x-said :text="$kicker"/>
    </p>
    <h1 class="font-display text-2xl font-bold tracking-wider">
        {{ $heading }}
    </h1>
    @if ($slot->isNotEmpty())
    <p class="text-base-content/70 text-sm font-mono mt-2 leading-relaxed">
        {{ $slot }}
    </p>
    @endif
</div>
