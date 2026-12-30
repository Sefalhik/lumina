@extends('layouts.admin')
@section('title', __('admin.dashboard_page_title'))

@section('content')

<x-admin.heading :kicker="__('admin.dashboard_subtitle')"
                 :heading="__('admin.dashboard_heading')"/>

<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-10">
    <div class="border border-primary/20 bg-base-200 p-6 hover:border-primary/60 transition-all duration-300">
        <p class="text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2">{{ __('admin.card_status_label') }}</p>
        <p class="font-display text-sm text-primary"><x-decor>◈</x-decor> {{ __('admin.card_status_value') }}</p>
    </div>
    <div class="border border-primary/20 bg-base-200 p-6 hover:border-primary/60 transition-all duration-300">
        <p class="text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2">{{ __('admin.card_operator_label') }}</p>
        <p class="font-display text-sm text-primary"><x-decor>⬡</x-decor> {{ auth()->user()->name }}</p>
    </div>
    <div class="border border-primary/20 bg-base-200 p-6 hover:border-primary/60 transition-all duration-300">
        <p class="text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2">{{ __('admin.card_security_label') }}</p>
        <p class="font-display text-sm text-primary"><x-decor>◈</x-decor> {{ __('admin.card_security_value') }}</p>
    </div>
</div>

{{-- Quick access --}}
<div>
    <p class="text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-4 font-mono">
        <x-decor>›</x-decor> {{ __('admin.quick_access') }}
    </p>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <a href="{{ route('admin.homepage.edit') }}"
           class="border border-primary/20 bg-base-200 p-6 hover:border-primary/60 hover:glow-box transition-all duration-300 group block">
            <p class="font-display text-sm text-primary group-hover:glow-primary transition-all">
                <x-decor>◈</x-decor> {{ __('admin.homepage_nav') }}
            </p>
        </a>
        <a href="{{ route('admin.identity.edit') }}"
           class="border border-primary/20 bg-base-200 p-6 hover:border-primary/60 hover:glow-box transition-all duration-300 group block">
            <p class="font-display text-sm text-primary group-hover:glow-primary transition-all">
                <x-decor>◈</x-decor> {{ __('admin.identity_nav') }}
            </p>
        </a>
        <a href="{{ route('admin.experiences.index') }}"
           class="border border-primary/20 bg-base-200 p-6 hover:border-primary/60 hover:glow-box transition-all duration-300 group block">
            <p class="font-display text-sm text-primary group-hover:glow-primary transition-all">
                <x-decor>◈</x-decor> {{ __('admin.experience_nav') }}
            </p>
        </a>
    </div>
</div>

@endsection
