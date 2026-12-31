@extends('layouts.auth')
@section('title', __('auth.setup_page_title'))

@section('content')
<div class="border border-primary/30 bg-base-200 p-8">

    <x-auth.heading :kicker="__('auth.setup_subtitle')" :heading="__('auth.setup_heading')">
        {{ __('auth.setup_hint') }}
    </x-auth.heading>

    {{-- QR Code --}}
    <div class="flex justify-center mb-6 p-4 bg-white rounded">
        {!! $qrSvg !!}
    </div>

    {{-- Manual key fallback --}}
    <div class="mb-6 p-3 bg-base-300 border border-primary/20">
        <p class="text-[10px] tracking-[0.3em] uppercase text-base-content/60 font-mono mb-1">
            <x-said :text="__('auth.setup_manual_key')"/>
        </p>
        <p class="font-mono text-sm text-primary break-all tracking-widest select-all">
            {{ $secret }}
        </p>
    </div>

    <x-auth.code-form :action="route('two-factor.setup.store', ['lang' => app()->getLocale()])"
                      :label="__('auth.setup_label_code')"
                      :submit="__('auth.setup_submit')"/>

</div>
@endsection
