@extends('layouts.auth')
@section('title', __('auth.challenge_page_title'))

@section('content')
<div class="border border-primary/30 bg-base-200 p-8">

    <x-auth.heading :kicker="__('auth.challenge_subtitle')" :heading="__('auth.challenge_heading')">
        {{ __('auth.challenge_hint') }}
    </x-auth.heading>

    <x-auth.code-form :action="route('two-factor.challenge.store', ['lang' => app()->getLocale()])"
                      :label="__('auth.challenge_label_code')"
                      :submit="__('auth.challenge_submit')"/>

</div>
@endsection
