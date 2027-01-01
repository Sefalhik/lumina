{{-- What the header holds beside the logo and the motion switch (LUMN-174). On a phone or a tablet, a
     button and the panel it opens; from `lg`, the panel dissolves (`contents`) and the same elements
     stand in the bar. One copy of each: the islands mount once, wherever they show.

     utils/disclosure.js opens and closes it, and takes the tabindex of the button away. Without JavaScript the
     focus opens it: Safari gives the focus to a pressed button only if it has one, and the panel has one of its
     own so that a press on its bare ground does not close it.

     The motion switch stays outside: stopping the animations never takes opening a menu (LUMN-11). --}}
<div data-disclosure class="max-lg:dropdown max-lg:dropdown-end lg:contents">
    <button type="button" tabindex="0" class="btn btn-ghost btn-sm lg:hidden" aria-label="{{ __('nav.menu') }}">
        <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>
        </svg>
    </button>
    {{-- No display of its own under `lg`: DaisyUI closes the panel with `display: none`, and a utility would
         win over it. The panel would be transparent, and still there to press.

         No transition: DaisyUI opens the panel with an animation, and only closes it with a transition.
         Narrowing the window closes it too, and it stayed 0.2 s in the flow of the bar, 89 pixels taller
         (LUMN-121).

         It scrolls, and the lists it holds open in its flow rather than over it: the header sticks to the
         top, so nothing that hangs below the screen could ever be reached. --}}
    <div id="header-menu" tabindex="-1" data-header-menu
         class="dropdown-content transition-none max-lg:mt-2 max-lg:max-h-[calc(100dvh-5rem)] max-lg:w-64 max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:border max-lg:border-primary/30 max-lg:bg-base-200 max-lg:p-2 max-lg:shadow-lg lg:contents">
        <div class="flex flex-col gap-1 lg:contents">
            {{ $slot }}
        </div>
    </div>
</div>
