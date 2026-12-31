{{-- The button of a form that asks who is there. One element holds its two texts: the button would space them apart. --}}
@props(['text'])
<button type="submit" class="btn btn-primary w-full font-display tracking-widest uppercase text-sm glow-box">
    <span><x-decor>›</x-decor> <x-said :text="$text"/></span>
</button>
