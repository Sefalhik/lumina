{{-- What an account leads to, in the menu of a phone as in that of a desk: the administration, for who may enter, and
     the way out. --}}
@role('admin')
<li>
    <a href="{{ route('admin.dashboard', ['lang' => app()->getLocale()]) }}"
       target="_blank" rel="noopener noreferrer"
       class="hover:text-primary uppercase">
        <x-said :text="__('nav.admin_panel')"/>
    </a>
</li>
@endrole
<li>
    <form method="POST" action="{{ route('logout', ['lang' => app()->getLocale()]) }}">
        @csrf
        <button type="submit" class="hover:text-primary uppercase w-full text-left">
            <x-said :text="__('nav.logout')"/>
        </button>
    </form>
</li>
