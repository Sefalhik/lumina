{{-- The six figures of the second factor, asked for when it is set up as at each login, and the way out. --}}
@props(['action', 'label', 'submit'])
<form method="POST" action="{{ $action }}" novalidate>
    @csrf

    <div class="form-control mb-6">
        <label class="label" for="code">
            <span class="label-text font-mono text-xs tracking-widest uppercase text-base-content/60">
                <x-decor>›</x-decor> {{ $label }}
            </span>
        </label>
        <input type="text" id="code" name="code"
               class="input input-bordered font-mono bg-base-300 w-full text-center text-2xl tracking-[0.5em] {{ $errors->has('code') ? 'border-error' : 'border-primary/30 focus:border-primary' }}"
               autocomplete="one-time-code"
               inputmode="numeric"
               pattern="[0-9]{6}"
               maxlength="6"
               required
               autofocus>
        @error('code')
            <p class="text-error text-xs mt-1 font-mono text-center">{{ $message }}</p>
        @enderror
    </div>

    <button type="submit"
            class="btn btn-primary w-full font-display tracking-widest uppercase text-sm glow-box">
        <span><x-decor>›</x-decor> {{ $submit }}</span>
    </button>
</form>

<div class="mt-6 border-t border-primary/10 pt-4">
    <form method="POST" action="{{ route('logout', ['lang' => app()->getLocale()]) }}">
        @csrf
        <button type="submit"
                class="btn btn-ghost btn-xs w-full font-mono tracking-wider text-base-content/30 hover:text-base-content/60">
            {{ __('auth.abort_logout') }}
        </button>
    </form>
</div>
