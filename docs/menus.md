# Menus that open

How a button that opens something is written here (LUMN-112): the languages, the themes, the menu of a phone, the account.
One behaviour, `resources/js/utils/disclosure.js`, whoever draws the menu. To read before adding one.

## Writing one

**In a view**, `data-disclosure` around a button and its panel, in that order. `app.js` finds it.

```blade
<div data-disclosure class="dropdown dropdown-end">
    <button type="button" tabindex="0" class="btn btn-ghost btn-sm">{{ __('nav.things') }}</button>
    <ul id="things" tabindex="-1" aria-label="{{ __('nav.things') }}" class="dropdown-content menu bg-base-200">
        <li><a href="{{ route('thing') }}" @if (…) aria-current="true" @endif>…</a></li>
    </ul>
</div>
```

**In an island**, `HeaderDropdown.vue`, which brings the button, its chevron and the panel:

```vue
<HeaderDropdown panel-id="things" panel-class="lg:w-44">
    <template #button><SaidText :text="t('things.label')" /></template>
    <ul :aria-label="t('things.label')">…</ul>
</HeaderDropdown>
```

- **The panel has an `id`**, unique in the page: the button names it with `aria-controls`, which the script writes.
- **What it holds is a plain list of links or buttons**, the one in use marked `aria-current`. Never `listbox`, `option` nor
  `menu`: an option holds nothing that can be pressed, and a `menu` promises the arrow keys of an application.
- **Never an `aria-expanded` by hand.** Without JavaScript it would lie.
- **The two `tabindex` of a view are for the page without JavaScript**, where DaisyUI opens on focus. Safari gives the focus
  to a pressed button only if it has one; the panel has one so that a press on its bare ground does not close it. The
  script removes the one of the button.
- **What it holds is heard**: its drawings are silent — [Writing for screen readers](screen-readers.md).

## What it does

| Gesture | Effect |
|---|---|
| Tab on a closed menu | goes past it, in one press |
| Enter, Space, a press on the button | opens, or closes |
| Escape | closes the innermost open one, and gives the focus back to its button |
| Tab out of it, either way | closes it |
| a press elsewhere | closes it at once; **in the menu around it, once the press is over** |

The last one matters on a phone, where a list unfolds in the flow of the menu. Folded as soon as the finger is down, it
would move what was pressed from under it.

## What holds it

| Test | What it refuses |
|---|---|
| `menus-in-views.test.js` | a menu written another way: a `dropdown` without `data-disclosure`, a `listbox`, a `<details>`, a panel without `id` |
| `disclosure.test.js` | a wrong behaviour, in every case — on the markup of `header-menu.blade.php` and `HeaderDropdown.vue` themselves |
| `menus.spec.js` | on real pages, in the three themes: **it finds the menus by itself**, goes past each, opens it, scans it with axe, looks for symbols said aloud, closes it. And 44 pixels for each row, on a phone |

A menu on another page than the homepage or the dashboard is not walked until its page is added to `menus.spec.js`.

**No test hears.** A new menu is opened on a phone with a screen reader before it enters a version:
[Listening to a page](screen-readers.md#listening-to-a-page).
