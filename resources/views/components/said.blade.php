@if ($apart)<span class="two-texts"><span {{ $attributes }} aria-hidden="true">{{ $slot->isEmpty() ? $text : $slot }}</span><span class="sr-only said">{{ $said }}</span></span>@else{{ $text }}@endif
