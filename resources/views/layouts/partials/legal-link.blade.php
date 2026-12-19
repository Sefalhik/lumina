{{-- The way to the legal page, from the footer of every public layout (LUMN-123). Named by the page's own
     title: a label of its own was translated differently from it in ten languages. --}}
<p class="{{ $legalLinkClass }} font-mono text-sm">
    <a href="{{ route('legal') }}"
       @if (request()->routeIs('legal')) aria-current="page" @endif
       class="inline-block py-1 text-base-content/70 underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary hover:decoration-primary focus-visible:text-primary">{{ __('legal.title') }}</a>
</p>
