{{-- A career drawn as the map of a railway line (LUMN-175). CvLineMap has placed everything: there is no
     number here that it did not give, and no style attribute, which the content security policy refuses.

     It is a double, for the eye and the mouse, of the line beside the positions: that one is what the
     keyboard and a screen reader go through, so that no one hears the same list twice. --}}
@props(['map'])
<div {{ $attributes->class('cv-map') }} aria-hidden="true" data-a11y-role="decorative">
    <svg viewBox="0 0 {{ $map['width'] }} {{ $map['height'] }}" focusable="false">
        @foreach (array_reverse($map['lines']) as $line)
        <path @class(['cv-map-line', 'cv-map-line-side' => $line['line'] > 0]) d="{{ $line['path'] }}"/>
        @if ($line['arrow'])
        <path @class(['cv-map-arrow', 'cv-map-arrow-side' => $line['line'] > 0]) d="{{ $line['arrow'] }}"/>
        @endif
        @endforeach
        @foreach ($map['stations'] as $station)
        <a href="#{{ $station['slug'] }}" tabindex="-1" class="cv-map-station" data-station="{{ $station['slug'] }}">
            <circle @class(['cv-map-stop', 'cv-map-stop-current' => $station['is_current']]) cx="{{ $station['x'] }}" cy="{{ $station['y'] }}" r="11"/>
            @foreach ($station['label'] as $line)
            <text class="cv-map-name" x="{{ $station['x'] }}" y="{{ $line['y'] }}">{{ $line['text'] }}</text>
            @endforeach
            <text class="cv-map-years" x="{{ $station['x'] }}" y="{{ $station['years_y'] }}">{{ $station['years'] }}</text>
        </a>
        @endforeach
    </svg>
    @if (count($map['lines']) > 1)
    <p class="mt-4 flex flex-wrap gap-x-8 gap-y-2 font-mono text-xs text-base-content/80">
        <span class="flex items-center gap-3"><i class="cv-key"></i>{{ __('cv.main_line') }}</span>
        <span class="flex items-center gap-3"><i class="cv-key cv-key-side"></i>{{ __('cv.side_line') }}</span>
    </p>
    @endif
</div>
