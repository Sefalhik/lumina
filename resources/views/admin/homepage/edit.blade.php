@extends('layouts.admin')
@section('title', __('admin.homepage_edit_title'))

@section('content')

<x-admin.heading :kicker="__('admin.homepage_edit_subtitle')"
                 :heading="__('admin.homepage_edit_heading')"/>

<x-admin.errors/>

<form method="POST" action="{{ route('admin.homepage.update', ['lang' => app()->getLocale()]) }}">
    @csrf
    @method('PUT')

    {{-- Tagline --}}
    <div class="mb-8">
        <label class="block text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2 font-mono"
               for="tagline_fr">
            <x-decor>›</x-decor> {{ __('admin.homepage_field_tagline') }}
        </label>
        <input id="tagline_fr" type="text" name="tagline[fr]"
               value="{{ old('tagline.fr', $content->getTranslation('tagline', 'fr', false)) }}"
               maxlength="200"
               class="input w-full bg-base-200 font-mono text-sm {{ $errors->has('tagline.fr') ? 'border-error' : 'border-primary/20 focus:border-primary/60' }}">
    </div>

    {{-- Subtitle --}}
    <div class="mb-8">
        <label class="block text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2 font-mono"
               for="subtitle_fr">
            <x-decor>›</x-decor> {{ __('admin.homepage_field_subtitle') }}
        </label>
        <input id="subtitle_fr" type="text" name="subtitle[fr]"
               value="{{ old('subtitle.fr', $content->getTranslation('subtitle', 'fr', false)) }}"
               maxlength="200"
               class="input w-full bg-base-200 font-mono text-sm {{ $errors->has('subtitle.fr') ? 'border-error' : 'border-primary/20 focus:border-primary/60' }}">
    </div>

    {{-- Bio --}}
    <div class="mb-8">
        <label class="block text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2 font-mono"
               for="bio_fr">
            <x-decor>›</x-decor> {{ __('admin.homepage_field_bio') }}
        </label>
        <textarea id="bio_fr" name="bio[fr]" rows="4" maxlength="1000"
                  class="textarea w-full bg-base-200 font-mono text-sm {{ $errors->has('bio.fr') ? 'border-error' : 'border-primary/20 focus:border-primary/60' }}">{{ old('bio.fr', $content->getTranslation('bio', 'fr', false)) }}</textarea>
    </div>

    {{-- Meta description --}}
    <div class="mb-10">
        <label class="block text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2 font-mono"
               for="meta_description_fr">
            <x-decor>›</x-decor> {{ __('admin.homepage_field_meta_description') }}
        </label>
        <input id="meta_description_fr" type="text" name="meta_description[fr]"
               value="{{ old('meta_description.fr', $content->getTranslation('meta_description', 'fr', false)) }}"
               maxlength="160"
               class="input w-full bg-base-200 font-mono text-sm {{ $errors->has('meta_description.fr') ? 'border-error' : 'border-primary/20 focus:border-primary/60' }}">
    </div>

    {{-- Skills --}}
    <div class="mb-10">
        <p id="skills-editor-label"
           class="block text-[10px] tracking-[0.3em] uppercase text-base-content/60 mb-2 font-mono">
            <x-decor>›</x-decor> {{ __('admin.homepage_field_skills') }}
        </p>
        <div id="skills-editor"
             aria-labelledby="skills-editor-label"
             data-initial-skills="{{ $content->getTranslation('skills', 'fr', false) ?: '[]' }}"
             data-icons="{{ json_encode(\App\Enums\SkillIcon::forJs()) }}">
        </div>
    </div>

    <div class="flex items-center gap-4">
        <button type="submit"
                class="btn btn-primary font-display tracking-widest uppercase text-sm glow-box">
            {{ __('admin.homepage_save') }}
        </button>
        <a href="{{ route('home', ['lang' => app()->getLocale()]) }}"
           target="_blank" rel="noopener noreferrer"
           class="btn btn-ghost btn-sm font-display tracking-widest uppercase text-xs border border-primary/20 hover:border-primary/60">
            {{ __('admin.homepage_preview') }}
        </a>
    </div>
</form>

@endsection
