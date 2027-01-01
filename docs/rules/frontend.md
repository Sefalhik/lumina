---
paths:
  - "resources/js/**"
  - "resources/views/**"
  - "resources/css/**"
---

# Rules — front end

## Structure

- Render public pages in Blade, for SEO. Mount each interactive widget as an **island**: its own
  `createApp()`, injected into its own DOM node. There is no global Vue application.
- What `app.js` imports at its top, every visitor downloads: an island few pages need is imported from
  its `load`. A budget holds it — [JavaScript](../javascript.md).
- Write components with `<script setup>` only, props through `defineProps`. Use `ref()` and
  `computed()` for values that are really reactive, never for a constant.
- Keep domain logic out of components: it lives in `resources/js/utils/`, as pure functions tested
  with Vitest. A component wires Vue primitives around them.
- What the header gains goes inside `<x-header-menu>`: a menu under `lg`, the bar itself above, one copy of
  each element. The motion switch stays outside. `tests/e2e/header.spec.js` measures every piece, from 320
  to 1440 pixels: a header can be covered without the page scrolling sideways.
- A menu opens when it is asked to, never on focus: `HeaderDropdown.vue` in an island, `data-disclosure` in a view —
  [Menus](../menus.md), to read before writing one.
- Never put a `display` utility on a DaisyUI `dropdown-content`: it wins over the `display: none` that closes
  it, and leaves a transparent panel to press. Lay out a child of it.
- Reference a route by its name, through Ziggy's `route()` — never a hard-coded URL.
- Read and write `localStorage` and `sessionStorage` through `readStored` and `storeQuietly`: a
  private window, blocked site data or a full quota makes a bare access throw. The legal page declares
  every key: a new one goes in `LegalNoticeService::STORED` — [Privacy](../privacy.md).

## Text

- French is the source. Blade reads `__()` from `lang/`; an island reads `useI18n()` and its JSON
  files. Never write a visible string in another language first — see the
  [translation rules](translations.md).

## Accessibility — WCAG 2.2 AA

- Every view is scanned by axe-core in all three themes: a new view or state must pass it.
- On near-black backgrounds, small muted text takes `/60` to `/70` opacity — never `text-secondary`.
  [The thresholds](../accessibility.md#color-contrast--safe-opacity-thresholds).
- **Write for the ear too** — [Writing for screen readers](../screen-readers.md), to read before a new view or
  component. A voice gets what the stylesheet draws, and no test knows how it says it.
  - A text drawn in capitals goes through `<x-said>`, or `SaidText.vue`: bare, it is spelt letter by letter.
  - A symbol — `⬡`, `›`, `//` — goes in `<x-decor>`. In SCSS, `content: '█' / ''`. In Vue, **both**
    `aria-hidden="true"` and `data-a11y-role="decorative"`.
  - A control that shows a text takes no `aria-label`: it replaces it. Say both in one text, with `as`.
  - No punctuation in an element of its own, and no word misspelt for a voice: braille shows it.
  - Add a public page to `tests/e2e/helpers/public-pages.js`, and listen to it on a phone before it enters a version.
- Never remove or redraw the focus ring: one rule draws it for the whole site. `hover:` covers keyboard focus too;
  in SCSS, write `:focus-visible` beside `:hover` — [The focus ring](../accessibility.md#the-focus-ring--where-the-keyboard-is).
- Ship every looping effect with its stopped state, in `when-motion-stopped`: every visitor can stop
  the animations (WCAG 2.2.2) — [Motion](../accessibility.md#motion--every-visitor-can-stop-it).

References: [JavaScript](../javascript.md), [accessibility](../accessibility.md), [screen readers](../screen-readers.md), [architecture](../architecture.md),
[homepage content](../homepage-content.md), [site identity](../site-identity.md).
