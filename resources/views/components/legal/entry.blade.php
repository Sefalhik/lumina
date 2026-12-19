{{-- An entry of the contents. The section being read (aria-current, set by utils/section-spy.js) gets a bar,
     a tint and the colour — never the colour alone (WCAG 1.4.1) —, and an underline where a high-contrast
     mode takes all three away. --}}
@props(['id'])
<a href="#{{ $id }}" {{ $attributes->class('block border-l-2 border-primary/20 py-1.5 pl-4 text-sm transition-colors hover:text-primary aria-[current]:border-primary aria-[current]:bg-primary/10 aria-[current]:text-primary forced-colors:aria-[current]:underline') }}>{{ __("legal.{$id}_heading") }}</a>
