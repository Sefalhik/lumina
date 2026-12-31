@extends('layouts.app')

@section('title', __('legal.title'))
@section('meta_description', __('legal.meta_description'))

{{-- Legal notice and privacy policy (LUMN-123). The sentences are in lang/fr/legal.php, the facts and the
     order of the page in LegalNoticeService: nothing is decided here. See docs/privacy.md. --}}

@section('content')

<div class="container mx-auto px-4 pt-12 pb-12 md:pt-16">

    <header class="console-panel">
        <p class="mb-4 font-mono text-sm uppercase tracking-[0.3em] text-base-content/70">
            <x-decor class="text-primary">//</x-decor> <x-said :text="__('legal.kicker')"/>
        </p>
        <h1 class="font-display text-3xl font-bold leading-tight tracking-tight text-base-content [overflow-wrap:anywhere] md:text-5xl">
            {{ __('legal.title') }}
        </h1>
        <x-legal.text class="mt-6 md:text-lg">{{ __('legal.intro') }}</x-legal.text>

        <h2 class="sr-only">{{ __('legal.summary_heading') }}</h2>
        <ul class="mt-8 grid gap-3 sm:grid-cols-2">
            @foreach ((array) __('legal.summary') as $fact)
            <li class="flex items-stretch border border-primary/25 bg-base-200">
                <span class="fn-key flex items-center px-3 font-bold" aria-hidden="true">0</span>
                <span class="px-4 py-3 font-body text-base text-base-content/90">{{ $fact }}</span>
            </li>
            @endforeach
        </ul>

        <p class="mt-8 font-mono text-sm text-base-content/70">{{ __('legal.updated', ['date' => $notice['updated']]) }}</p>
        <p class="mt-3 max-w-2xl font-body text-sm leading-relaxed text-base-content/70">
            {{ __('legal.authority') }}
            @if (app()->getLocale() !== 'fr')
            <x-legal.link href="{{ route('legal', ['lang' => 'fr']) }}" hreflang="fr">{{ __('legal.read_french') }}</x-legal.link>
            @endif
        </p>
    </header>

    <div class="mt-10 gap-12 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">

        {{-- data-section-spy: utils/section-spy.js sets aria-current on the section being read. Taller than a
             low window, the contents scroll on their own rather than lose their last entries. --}}
        <nav data-section-spy aria-labelledby="legal-contents"
             class="console-panel mb-12 lg:sticky lg:top-24 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto">
            <p id="legal-contents" class="mb-4 font-mono text-xs uppercase tracking-[0.3em] text-base-content/70"><x-said :text="__('legal.contents_label')"/></p>
            <ol class="space-y-5">
                @foreach ($notice['contents'] as $part => $sections)
                <li>
                    <x-legal.entry :id="$part" class="font-display tracking-wide text-base-content" />
                    <ol class="mt-2 space-y-1">
                        @foreach ($sections as $section)
                        <li><x-legal.entry :id="$section" class="font-body text-base-content/70" /></li>
                        @endforeach
                    </ol>
                </li>
                @endforeach
            </ol>
        </nav>

        <div class="min-w-0 space-y-16">

            <x-legal.part id="notice">
                <x-legal.section id="publisher">
                    <x-legal.text class="mb-5">{{ __('legal.publisher_text') }}</x-legal.text>
                    @if ($notice['publisher'] !== [])
                    <dl class="mb-5 border-b border-primary/10">
                        @isset($notice['publisher']['name'])
                        <x-legal.fact label="name">{{ $notice['publisher']['name'] }}</x-legal.fact>
                        @endisset
                        @isset($notice['publisher']['email'])
                        <x-legal.fact label="contact"><x-legal.link href="mailto:{{ $notice['publisher']['email'] }}">{{ $notice['publisher']['email'] }}</x-legal.link></x-legal.fact>
                        @endisset
                    </dl>
                    @endif
                    <x-legal.text>{{ __('legal.publisher_identity') }}</x-legal.text>
                </x-legal.section>

                <x-legal.section id="host">
                    <x-legal.text class="mb-5">{{ __('legal.host_text') }}</x-legal.text>
                    <dl class="border-b border-primary/10">
                        <x-legal.fact label="name"><x-said :text="$notice['host']['name']" name :capitals="false"/></x-legal.fact>
                        <x-legal.fact label="address" lang="fr">{{ $notice['host']['address'] }}</x-legal.fact>
                        <x-legal.fact label="registration" lang="fr">{{ $notice['host']['registration'] }}</x-legal.fact>
                        <x-legal.fact label="phone"><x-legal.link href="{{ $notice['host']['phone_link'] }}">{{ $notice['host']['phone'] }}</x-legal.link></x-legal.fact>
                        <x-legal.fact label="website"><x-legal.link href="{{ $notice['host']['url'] }}" rel="noopener noreferrer">{{ $notice['host']['site'] }}</x-legal.link></x-legal.fact>
                    </dl>
                </x-legal.section>
            </x-legal.part>

            <x-legal.part id="privacy">
                <x-legal.section id="records">
                    <x-legal.text class="mb-6">{{ __('legal.records_text') }}</x-legal.text>
                    <div class="space-y-6">
                        @foreach ($notice['records'] as $record => $durations)
                        <article class="border border-primary/25 bg-base-200 px-5 pt-5 pb-2">
                            <h4 class="mb-4 font-display text-base tracking-wide text-base-content">{{ __("legal.records.{$record}.name") }}</h4>
                            <dl>
                                <x-legal.fact label="what">{{ __("legal.records.{$record}.what") }}</x-legal.fact>
                                <x-legal.fact label="why">{{ __("legal.records.{$record}.why") }}</x-legal.fact>
                                <x-legal.fact label="how_long">{{ __("legal.records.{$record}.how_long", $durations) }}</x-legal.fact>
                            </dl>
                        </article>
                        @endforeach
                    </div>
                </x-legal.section>

                <x-legal.section id="backups">
                    <x-legal.text>{{ __('legal.backups_text', $notice['backups']) }}</x-legal.text>
                </x-legal.section>

                <x-legal.section id="access">
                    <x-legal.text>{{ __('legal.access_text') }}</x-legal.text>
                </x-legal.section>

                <x-legal.section id="basis">
                    <x-legal.text>{{ __('legal.basis_text') }}</x-legal.text>
                </x-legal.section>

                <x-legal.section id="browser">
                    <x-legal.text class="mb-6">{{ __('legal.browser_text') }}</x-legal.text>
                    <ul class="grid gap-4 xl:grid-cols-2">
                        @foreach ($notice['browser'] as $item)
                        <li class="border border-primary/25 bg-base-200 p-5">
                            <code data-stored="{{ $item['kind'] }}" class="font-mono text-base font-bold text-primary [overflow-wrap:anywhere]">{{ $item['name'] }}</code>
                            <p class="mt-2 font-body text-base leading-relaxed text-base-content/90">{{ __("legal.browser.{$item['purpose']}") }}</p>
                            <p class="mt-3 font-mono text-sm text-base-content/70">
                                {{ __("legal.browser_kind.{$item['kind']}") }} <x-decor class="text-primary">·</x-decor>
                                {{ __("legal.browser_lifetime.{$item['kind']}", $notice['records']['session']) }}
                            </p>
                        </li>
                        @endforeach
                    </ul>
                </x-legal.section>

                <x-legal.section id="rights">
                    <x-legal.text>{{ __('legal.rights_text') }}</x-legal.text>
                    <x-legal.text class="mt-4">{{ __('legal.rights_hint') }}</x-legal.text>
                    @isset($notice['publisher']['email'])
                    {{-- bg-none: DaisyUI's invisible grain would keep axe from judging the contrast. --}}
                    <p class="mt-6"><a href="mailto:{{ $notice['publisher']['email'] }}" class="btn btn-primary bg-none h-auto min-h-12 whitespace-normal py-2 font-display text-sm tracking-wide">{{ __('legal.rights_contact') }}</a></p>
                    @endisset
                    <x-legal.text class="mt-8">
                        {{ __('legal.rights_complaint') }}
                        <x-legal.link href="{{ $notice['complaint_url'] }}" hreflang="fr" rel="noopener noreferrer">{{ __('legal.rights_complaint_link') }}</x-legal.link>
                    </x-legal.text>
                </x-legal.section>
            </x-legal.part>
        </div>
    </div>
</div>

@endsection
