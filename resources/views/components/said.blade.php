@if ($apart)<span {{ $attributes }} aria-hidden="true">{{ $text }}</span><span class="sr-only said">{{ $said }}</span>@else{{ $text }}@endif
