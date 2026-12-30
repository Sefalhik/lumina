{{-- Every reason a form of the administration was refused, above it; nothing when it was not. --}}
@if ($errors->any())
<div class="mb-6 border border-error/40 bg-error/10 px-5 py-3 font-mono text-xs tracking-widest text-error uppercase">
    @foreach ($errors->all() as $error)
    <p><x-decor>✗</x-decor> {{ $error }}</p>
    @endforeach
</div>
@endif
