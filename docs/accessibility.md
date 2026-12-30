# Accessibility (WCAG 2.2 AA)

The target is WCAG 2.2, level AA (LUMN-244). All views are axe-scanned against it in `tests/e2e/accessibility.spec.js`
(3 themes × N pages), with **every** rule of axe for those levels, named one by one: asked for by tag, it leaves out in
silence those it calls experimental or keeps off. What axe cannot judge is in `tests/e2e/keyboard.spec.js` and below.

**Not held yet, so never announced**: [What is missing](#what-is-missing).

## WCAG 2.2 — a verdict for each new criterion

| Criterion | Verdict | Proof |
|---|---|---|
| 2.4.11 Focus Not Obscured | held: `scroll-padding-top` on the page keeps the room of the sticky header, for a focus as for a section reached by its link. Not on each element: a date field gives the focus to a part of itself | `keyboard.spec.js`, both ways, desk and phone |
| 2.5.7 Dragging Movements | held on the public pages, which drag nothing. **Not in the skills editor** (administration) | LUMN-136 |
| 2.5.8 Target Size | held, menus closed | axe; the header at every width, `header.spec.js` |
| 3.2.6 Consistent Help | held: the contacts are in the footer, one layout for every public page | `layouts/app.blade.php` |
| 3.3.7 Redundant Entry | held: neither the login nor the second factor asks for anything twice | reading |
| 3.3.8 Accessible Authentication | held: a password manager fills both forms, and a code can be pasted | `AccessibleAuthenticationTest` |

### What is missing

- **The menus of the languages and the themes, once open** (LUMN-112): an option that holds a link (4.1.2), descriptions
  too pale (1.4.3), a target too small (2.5.8), and Escape does not close them (1.4.13). The scans see them closed.
- **The skills editor**, by drag and drop alone (2.1.1, 2.5.7): administration only, LUMN-136.

## The name of a control holds the text it shows

Whoever commands by voice says what they read (2.5.3). **Never an `aria-label` on a control that shows a text**: it
replaces it. Write the text, then what it adds in a `sr-only`: « FR, Changer de langue ». A text drawn twice by an effect
is read twice: `content: attr(data-text) / ''` — the empty text after the slash silences the copy.

## Color contrast — safe opacity thresholds

Dark-themed UIs with near-black backgrounds require higher opacity than typical designs. Thresholds below apply to lighter base colors (e.g., `text-base-content`, `text-primary`).

| Text size | Utility opacity | Status |
|-----------|----------------|--------|
| 10px (`text-[10px]`) | `/40` | ❌ fails (~2.6:1) |
| 10px | `/60` | ✅ passes (~4.8:1) for light base colors |
| 12–14px (`text-xs`, `text-sm`) | `/50` | ❌ fails (~3.5–4.1:1) |
| 12–14px | `/70` | ✅ passes (~5:1) for light base colors |
| Any, on `base-300` | `/60` | ❌ fails in Sprawl (4.46:1): take `/70` |
| Any | `text-secondary/50` | ❌ fails |
| Any | `text-secondary` (full opacity) | ✅ passes: 5.3:1 at the least, in the three themes |

When in doubt, prefer higher opacity — the design intent of "muted" labels is preserved at `/60`–`/70`. Give `text-secondary` no opacity at all: it has little to spare.

## The focus ring — where the keyboard is

Whoever moves with the keyboard must see where they are: **WCAG 2.4.7**, level AA, on which axe gives no
verdict. The ring existed from the start and nobody could see it (LUMN-27): DaisyUI draws it in the colour of
the button, and the halo of `.glow-box` shines in that same colour — 2.5:1 to 2.9:1 measured, 3:1 required
(1.4.11). It also removes the ring from the entries of a menu.

- **One ring for everything**, in `resources/css/scss/_effects.scss`: `:focus-visible`, two pixels, in
  `--color-base-content` — the colour the palette promises on every background. No component draws its own.
- **The halo steps aside** while its button holds the focus. Changing the ring's colour alone was not enough: in
  Sprawl and Neon Noir, the text is as light as the halo.
- **Inside the entries of a menu**: a list that scrolls cuts what is drawn around its entries.
- **What the pointer lights up, the keyboard lights up.** `resources/css/app.css` redefines Tailwind's `hover`
  variant: `hover:` and `group-hover:` apply to keyboard focus as well. Never write a `focus-visible:` beside a
  `hover:`. In SCSS, nothing does it for you: write both selectors.
- **The mouse gets no ring** on a button: `:focus-visible` does not answer to a click. Check by hand with Tab.

`tests/e2e/focus-ring.spec.js` walks the keyboard through one element of each kind and measures the ring **on the
pixels drawn**, its two neighbours included: the styles were right all along, and the ring invisible.

## A theme's palette — tested where axe cannot see

The axe scan judges what the scanned pages render, and nothing else. A colour no scanned page shows
— an error message appears only after a refused form, a warning badge nowhere yet — can drift below
AA with every test green. The palettes are therefore checked at the level where they are decided
(LUMN-103): `scripts/__tests__/palette-contrast.test.js` reads the OKLCH values of
`resources/css/scss/_themes.scss`, converts them with `scripts/palette-contrast.js`, and checks
every text colour on every background at 4.5:1 or more, with the opacities
[the thresholds](#color-contrast--safe-opacity-thresholds) allow — and, for Sprawl, its ticket's table to ±0.05.

**Change a token, run that test.** A value that is not a plain `oklch(L% C Hdeg)` is refused rather
than skipped. **Every theme is held to 4.5:1**, on every text colour and background (LUMN-243); Sprawl's exact
ratios are checked besides, because its ticket promised them.

## Motion — every visitor can stop it

The site is animated on purpose — the snow, the neon pulse, the glitch, the flicker, the blinking
cursor, the rain, the boot sequence — and **WCAG 2.2.2 "Pause, Stop, Hide" is level A**: whatever
moves or blinks on its own for more than five seconds, next to other content, must be stoppable,
**decoration included** (LUMN-11). Honouring `prefers-reduced-motion` is not enough: none of the
techniques the W3C lists as sufficient for 2.2.2 relies on it, and it only serves visitors who know
where their system hides the setting. Hence a switch, on every page.

**The rule**, written once, in `resources/js/utils/motion.js`:

- a choice made with the switch wins, **both ways** — a visitor whose system asks for reduced motion
  can turn animations back on;
- without a choice, the system's preference decides.

Only `on` and `off` are choices; any other value is none, everywhere.

**Where it lives** — three places that must say the same thing, which is why only one of them
carries the rule as code:

| Place | What it does |
|---|---|
| `layouts/partials/restore-preferences.blade.php` | before the first paint, copies the stored choice (`localStorage.motion`) onto `<html data-motion>`, as it does the theme. It validates nothing: that would write the rule a third time. One copy, included by the three layouts |
| `when-motion-stopped` in `resources/css/scss/_effects.scss` | the stopped state of every looping effect, declared once and applied on `[data-motion='off']`, or under the reduced-motion query when `data-motion` is not `on`. The stylesheet therefore follows the preference **without JavaScript**, and when it **changes during the visit** |
| `utils/motion.js` | the rule, for what only a script can stop — the snow, the boot sequence — and for the switch, `MotionToggle.vue` |

**Frozen, not removed.** A stopped effect keeps its look: the neon glow at the pulse's brightest
moment (`$neon-glow-peak` — also the state in which its contrast is lowest, so the scans of
`accessibility.spec.js` with animations stopped check the worst case), the cursor shown, the rain
still, the snow on one frame. Brief hover and focus transitions stay: they are asked for, and they
do not loop.

**The switch** (`MotionToggle.vue`): a `<button>` with `aria-pressed`, named "Animations" in the 24
languages — a name that never changes with the state, which `aria-pressed` carries. It sits in the
header **before the language switcher**, so the keyboard reaches it without crossing 24 languages,
and on the login page too. It follows a choice made — or cleared — in another tab, and a preference
that changes while no choice was made (`watchMotion()`); it only displays what that reports. A
browser that refuses to store the choice, or even to read it, still stops the page.

**A glide is motion too.** Choosing an entry of a page's contents scrolls smoothly to its section —
only where a `data-section-spy` is on the page — and jumps once animations are stopped, by the switch
or the preference (LUMN-123). **Reaching anything by keyboard never glides**: a browser drops what is asked of
it during a glide, Enter in Chromium (LUMN-246), the next stop in Safari, whose element stayed off the screen.

**A page without the switch does not loop.** The error pages have none: the switch is an island, and an island
may be what broke (LUMN-105). Their effects run for three seconds, then freeze — under the five that 2.2.2
allows. `tests/e2e/error-pages.spec.js` reads when each one ends.

**Adding a looping effect**: give it its stopped state inside `when-motion-stopped`, in the same
change. `tests/e2e/motion.spec.js` lists every looping animation the browser runs, by name and
without a list of its own: an effect without a stopped state fails it on its first run.

## Motion — the dead channel's snow

Sprawl's sky is an animated grain (LUMN-103): a canvas behind the page, `DeadChannel.vue`, driven by
the pure functions of `resources/js/utils/dead-channel.js`. Four guarantees, each with its test:

| Guarantee | Why | Proven by |
|---|---|---|
| No pixel lighter than `base-300` | the palette's promises are checked on `base-300`, so they hold on every grain | Vitest, and on the canvas itself in `tests/e2e/dead-channel.spec.js` |
| The mean luminance of every frame is the same | grain, never a flash of the whole screen (WCAG 2.3.1): a frame is a fixed pool of values, only shuffled | Vitest |
| Nothing moves once animations are stopped — by the switch or the preference | one frame is drawn, then the canvas stays still | Vitest on the controller; E2E with the switch and with the preference emulated |
| Nothing runs that nobody sees | the timer stops in a hidden tab and in the other themes | E2E, on the frame counter `data-frames` |
| A colour it cannot read stops it | a canvas ignores a colour it cannot parse — an empty token, an unknown syntax — and keeps painting in black, silently; `colourChannels()` detects the refusal, and the snow stops and says so once | Vitest, and E2E with a broken token |

**axe still judges the text above it.** A background drawn behind text can turn axe's contrast check
from a verdict into "incomplete" — which removes the check instead of failing it. Measured on
2026-11-12: the canvas, a sibling behind the content, leaves every verdict as it was. axe judges the
text on `base-100`; the grain's ceiling covers the rest.

**A background image hides an element from the contrast check.** DaisyUI layers an invisible grain
image under every button (`background-image: none, var(--fx-noise)`, even with `--noise: 0`), and
axe answered "incomplete" for the hero's primary button: its contrast had never been judged. Sprawl
sets `background-image: none` on its buttons — one `none`: axe reads `none, none` as an image still.
Neon Noir's was not either until LUMN-243 made it the default: same cause, same fix.
`tests/e2e/accessibility.spec.js` requires **no "incomplete" contrast at all** on the homepage of both
themes, and every text of the hero among the judged ones.

**The text sits on screens, not on the snow.** On the homepage, the hero, the about section and the
skills are `.console-panel`s: in Sprawl, opaque `base-100` with a thin phosphor border, the grain
showing only around them (LUMN-103, option A). Not `base-200`: the subtitle's pulsing glow
(`neon-pulse-slow`, a `text-shadow`) lightens what axe takes for the text's background, and on
`base-200` it fell to 4.29:1 at the peak of the pulse — under load only, since the result depends
on the moment of the pulse. **A glowing text needs its contrast checked on its darkest likely
background**, and a background change near one deserves several full runs, not one.

## Motion — the intrusion on hover and focus

Sprawl's second effect (LUMN-103): a link or a button that the pointer reaches, or the keyboard
focuses, shudders once — the red and cyan channels of `.glitch`, split for 200 ms, the text shifted
by a few pixels. CSS only, `sprawl-intrusion` in `resources/css/scss/_effects.scss`: a CSS animation
starts when its selector begins to match, so it plays once per approach, and never loops.

| Guarantee | Why | Proven by |
|---|---|---|
| Once per hover or focus, never in a loop | a burst on approach is atmosphere; a repeating one pulls the eye away from what is read | E2E, counting the browser's `animationstart` and `animationiteration` events |
| The focus ring is drawn through the burst | the effect must never hide where the keyboard is (LUMN-27) | E2E: the burst is paused, sampled every 25 ms, and the ring compared with the one after it |
| Animations stopped, a change of colour | the two channels, still, for as long as the hover or focus lasts | E2E, with the preference emulated |
| That change of colour keeps the contrast | it lasts as long as the state, so it is text like any other; every other scan sees the page at rest | axe on a hovered link, a hovered button and a focused footer link, a verdict required |

**An effect on a focused element touches nothing that draws the ring**: no `outline`, no `clip-path`,
no `opacity`. A `clip-path` clips the outline with the element, and is the easiest way to make the
ring vanish for a frame without any test noticing. Inline links take no `transform`: on them, only
the colours split.

**The footer's `.glitch-hover` is Néon's only**: it repeats for as long as the pointer stays, which
the intrusion replaces in Sprawl. Its pause had never worked: an `animation-play-state` written
before the `animation` shorthand is reset by it, and the labels glitched all the time. **Write
`paused` inside the shorthand.**

## Decorative elements — drawn, never said

A screen reader names what it meets: « ⬡ Backend » is heard « white hexagon, Backend ». Nearly every line of the site
began that way (LUMN-253), and axe had nothing to say.

- **In a view, a symbol goes in `<x-decor>`**, never bare. It sets `aria-hidden="true"`, for the screen reader, and
  `data-a11y-role="decorative"`, for `axeCheck()`: axe judges the contrast of a hidden element all the same, and WCAG
  1.4.3 exempts decoration. A component of Vue writes both.
- **Never in a translation**: the view adds it. **In a stylesheet**, silence it: `content: '█' / ''`.
- **Hiding a separator glues its two words**: write what is said in its place in a `sr-only`, as `<x-brand>` does.
- A sign with a meaning is not decoration: name it.

`spoken-text.spec.js` listens to the pages and refuses whatever is neither a letter, a figure nor a punctuation mark,
without a list; `silent-decoration.test.js` reads the views, translations and styles no test opens.
