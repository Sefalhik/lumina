# Writing for screen readers

How a view, a component of Vue, a translation or a stylesheet is written, so that the page is as good to hear as to look
at. Everything here was heard first, with Orca on 2026-12-30 and with TalkBack on a phone the day after, on pages where
every automatic check was green (LUMN-253, LUMN-254). The rules that load with the code are in
[Front end](rules/frontend.md#accessibility--wcag-22-aa).

**The one idea.** The eye reads the drawing, the ear reads what the browser hands over, and the browser hands over **what
the stylesheet draws**: capitals, symbols, the text of a `::before`. Where the two should differ, write two texts: one
drawn and hidden from the voice, one said and seen by nobody.

## The traps

| Write | What is heard | Write instead |
|---|---|---|
| `class="uppercase"` around a bare text | « N, E, U, R, O… »: a voice takes a word in capitals that it does not know for an acronym | [`<x-said>`](#two-texts-x-said) |
| `CARDASCIA`, a name typed in capitals | the same | `<x-said … name>`, or type it as a name |
| `⬡ Backend`, `› Login`, `//` | « white hexagon, Backend » | [`<x-decor>`](#symbols-x-decor) |
| a flag, `🇫🇷 Français` | « emoji », or the name of the country, before each name | the same |
| a comma in an element of its own | « comma » | one text: `:as="'Tech Lead, Interfaces'"` |
| two words parted by a hidden symbol | one word, glued | say what parts them: `Elosi, Lille` |
| `content: '█'` in a stylesheet | « full block » | `content: '█' / ''`: the text after the slash is what is said |
| `content: attr(data-text)` for an effect | the text, twice | `content: attr(data-text) / ''` |
| `aria-label` on what shows a text | the label **alone** | [the text, then what it adds](#the-name-of-a-control) |
| a list written as words in a row | one long breath: « PHP Laravel Symfony… » | `<ul>` and `<li>`. The skills of the homepage still wait for it (LUMN-31) |
| `CV \| Name` as the title of a page | « chevaux, vertical bar », before anything else: a title has one text | in full, with a dash: « Curriculum vitae — Name » |
| a title written as a `<p>` | nothing to jump to: a screen reader goes from heading to heading | the `<h2>` or `<h3>` of its rank |
| English in a French page | French sounds on English words | `lang="en"` on the element |

## Two texts: `<x-said>`

```blade
<h2 class="uppercase"><x-said :text="__('home.about_heading')"/></h2>          {{-- capitals: drawn, not said --}}
<x-said :text="$link['label']" :as="__('footer.social_aria', …)"/>             {{-- other words for the ear --}}
<x-said :text="$item['employer']" name :capitals="false"/>                     {{-- a name that may be in capitals --}}
<x-said :text="$item['period']" :capitals="false"/>                        {{-- a TwoTexts: a service wrote both --}}
<x-said :text="$tech" :capitals="false"/>                                      {{-- one text, unless a rule changes it --}}
```

In an island, `SaidText.vue`: `<SaidText class="uppercase" :text="t('…')" :as="…" />`. The class and the attributes go to
the text that is drawn. The other one is `sr-only said`: out of the capitals, and out of what is copied. Without that,
whoever copies the CV pastes « LES ARRÊTSLes arrêts ».

- **`uppercase`, `lowercase` or `capitalize` on an element, or above it: every text inside goes through it.**
- **`:capitals="false"`** when no class changes the letters. The text stands alone, unless a rule below applies.
- **Never in an `<option>`, a `<title>` or a `<textarea>`**: they hold a text and no element, and would show both. Refused by
  `silent-decoration.test.js`.
- **Beside bare words, it gets an element of its own**: `<p>Mon <span><x-said …/></span> en ligne</p>`. A stylesheet does not
  see a bare word, and would frame the whole line. `spoken-text.spec.js` refuses it on the pages it opens.
- **The rules on words are PHP's.** `SaidText.vue` says what it is given: no text of an island needs one, and a test holds it.
- **Beware of nested quotes**: `:text="__("…")"` is not an attribute. Blade leaves the tag as it is, the text vanishes, and
  nothing fails but `ListenedPagesTest`.
- **In a test, a text is there twice.** Name an element by its role and its name. In PHP, `ReadsPages` has `texts()` for
  what is shown and `said()` for what is heard.

- **The two lie in one box, `.two-texts`, the said over the drawn.** A screen reader draws a frame around what it reads, the
  box of that text. Set beside the other, one pixel wide, it put TalkBack's frame to the right of every such text
  (LUMN-256). Alone in its element, decoration aside, the text takes the box of that element, as any text does.

## Symbols: `<x-decor>`

- It sets `aria-hidden="true"`, for the screen reader, and `data-a11y-role="decorative"`, for `axeCheck()`: axe judges the
  contrast of a hidden element all the same, and WCAG 1.4.3 exempts decoration. A component of Vue writes both.
- **Never in a translation**: the view adds it.
- A sign with a meaning is not decoration: name it.

## The name of a control

Whoever commands by voice says what they read (WCAG 2.5.3): the name of a button or a link holds the text it shows. **Never
an `aria-label` on a control that shows a text**: it replaces it. Say the text, then what it adds, in one: `FR, Changer de
langue`. A control that shows only a drawing takes the `aria-label`.

## Abbreviations and figures

**A word is never misspelt for the ear.** A braille display would show the mistake, a search in the page would miss the
word, and the next voice may say it well. What is written must stay right, whoever reads it.

What may be done is to write it **another right way**. `App\Services\SpokenTextService` holds those rules, for every
`<x-said>`:

| Written | A French voice says | Said instead |
|---|---|---|
| `CV` | « chevaux », the unit of power | `C.V.` |
| `PHP 8.6` | « 8 Philippine pesos point 6 »: PHP is a currency too | `PHP, 8.6` |
| `CYLANDE`, marked as a name | nine letters | `Cylande` |
| `11/2016`, the month of a position | « onze 2016èmes »: a fraction | `novembre 2016`, written by ICU in the language of the page: `CvService::period()` |

- **A new rule is heard before it is written**, on a real voice, with its alternatives side by side.
- **What the voice alone gets wrong is left alone.** « Neuromatrix » loses its x in Google's French voice, in any case.
- An acronym stays as it is: SNCF, API, OWASP.

## What the tests hear, and what they never will

| Test | What it refuses |
|---|---|
| `spoken-text.spec.js`, on each public page | a symbol said; a text the stylesheet changes; punctuation alone; a word of five letters or more in capitals, in a text or a label; a date in figures; a text said twice in a row; the text for the ear, copied with the other |
| `spoken-text.spec.js`, on a phone and on a desk | a text for the ear that does not lie over the one that is drawn |
| `silent-decoration.test.js` | a symbol in a view, a translation or a style that no browser test opens |
| `ListenedPagesTest`, in the HTML alone | a public page that `helpers/public-pages.js` does not list; a component Blade could not read; a bare text under `uppercase`, up to what no browser test opens: the second factor, a refused form, the menus of an account |

- **Ask the browser, not Playwright.** `getByRole()`, `ariaSnapshot()` and axe read the text of the page, capitals aside:
  all were green. `textsHandedOver()` asks Chromium for its accessibility tree, the only one a test can read.
- **No test knows how a word is pronounced**, nor whether a page is bearable. Only an ear does.
- **The administration is not held to it yet**: symbols, yes; capitals, no.

## Listening to a page

**A new view is listened to before it enters a version**, once, on a phone. Ten minutes: from the top, then from heading
to heading, then with a finger on the screen, as many do.

**TalkBack** (Android). Settings → Accessibility → TalkBack, and turn its shortcut on. Holding both volume keys turns it on
and **off**: try that first, every gesture of the phone changes.

| To | Do |
|---|---|
| go to the next element, or the one before | swipe right, or left |
| activate it | tap twice, anywhere |
| scroll | two fingers |
| silence it | tap once with two fingers |
| read from the top | tap once with three fingers, then choose it in the menu |
| go from heading to heading | swipe up then down in one stroke until « Headings », then swipe down |

**Orca** (Linux). `Insert` + `Space` opens its settings. `H` goes to the next heading, `Tab` to the next control. Its French
voice, eSpeak, is hard to follow: good for the order and the symbols, not to judge a pronunciation.

Note what is spelt, said twice, glued, missing, or without sense, and a frame that is not around what is read. Then settle it by ear: a small page with each way of
writing it, opened on the same phone. That is how `C.V.` was chosen.

## Sources

- [Don't Override Screen Reader Pronunciation](https://adrianroselli.com/2023/04/dont-override-screen-reader-pronunciation.html),
  Adrian Roselli: braille, search in the page, translation, and rewording instead.
- [Mozilla, bug 1372868](https://bugzilla.mozilla.org/show_bug.cgi?id=1372868): short words in capitals, spelt.
- WCAG 2.2: [1.3.1](https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html) for lists and headings,
  [2.5.3](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) for the name of a control,
  [3.1.2](https://www.w3.org/WAI/WCAG22/Understanding/language-of-parts.html) for the language of a part.
