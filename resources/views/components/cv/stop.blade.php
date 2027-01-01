{{-- A stop of the upright line: the entry of a position. The one being read (aria-current, set by
     utils/section-spy.js) gets a filled stop, a tint and the colour — never the colour alone (WCAG 1.4.1) —,
     and an underline where a high-contrast mode takes all three away. --}}
@props(['item'])
<a href="#{{ $item['slug'] }}" @class(['cv-stop', 'cv-stop-side' => $item['is_beside']])>
    <i class="cv-stop-track"></i><i class="cv-stop-mark"></i>
    <span class="cv-stop-name"><x-said :text="$item['employer']" name :capitals="false"/></span>
    <span class="block font-mono text-xs text-base-content/75"><x-said :text="$item['period']" :capitals="false"/></span>
    @if ($item['is_beside'])
    <span class="block font-mono text-xs text-base-content/75">{{ __('cv.side_line') }}</span>
    @endif
</a>
