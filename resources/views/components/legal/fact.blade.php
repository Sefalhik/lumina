{{-- A line of a description list: what it is about, then the fact. --}}
@props(['label'])
<div class="grid gap-1 border-t border-primary/10 py-3 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
    <dt class="pt-0.5 font-mono text-xs uppercase tracking-[0.15em] text-base-content/70"><x-said :text="__('legal.labels.'.$label)"/></dt>
    <dd {{ $attributes->class('font-body text-base leading-relaxed text-base-content/90 [overflow-wrap:anywhere]') }}>{{ $slot }}</dd>
</div>
