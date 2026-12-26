# JavaScript — what a visitor downloads

A public page is readable without JavaScript: Blade renders it. What the islands add is paid by every
visitor, on a phone first — the browser downloads, compiles and runs all of it before a switch
answers. Until LUMN-126 one script held everything: 528 kB, of which two thirds served other pages, or
nothing at all.

## Two ways to ship an island

`resources/js/app.js` lists the islands; `utils/islands.js` mounts those whose element is on the page.

| An island used… | Is imported… | Today |
|---|---|---|
| on every page | at the top of `app.js`: it is in the script every page downloads | the theme, language and motion switches, the dead channel |
| on few pages, or in few visits | from its `load`, with `import()`: a file of its own, asked for when its element is there | the skills editor |
| only under a condition the page can tell | the same, with a `when` | the boot sequence |

```js
{
    id: 'my-island',                     // the element Blade leaves for it
    when: () => somethingToDo(),         // optional: no → never downloaded
    load: async () => (await import('./components/MyIsland.vue')).default,
    props: ({ items }) => ({ items }),   // optional: from the element's data attributes
},
```

**The condition of a `when` lives apart from what it guards**: `utils/boot-gate.js` is two imports
long. Written in `utils/boot-sequence.js`, it would bring the whole sequence into every page in order
to find out that it does not play.

**An island that cannot be downloaded takes no other with it.** Each is loaded on its own, and its
failure is left to the browser to report.

## One language per page

`loadTranslations()` (`utils/i18n.js`) downloads the file of the page's language and no other. French
takes over when that file cannot be had, or when the page speaks a language without one. It is not
downloaded beside another language "in case a key is missing": `i18n/__tests__/locales.test.js` holds
every language to exactly the keys of French.

## The budget

`scripts/__tests__/javascript-build.test.js` builds the site in memory, in half a second — never the
`public/build` of another day — and reads what Rolldown put in each file. It fails when:

- what every page downloads goes past **170,000 bytes** minified (160,295 on 2026-12-19). Vite's own
  warning, at 500 kB, only warns, and its threshold is left alone;
- a package joins those every page downloads. The list is written in full: one more is a decision;
- a language, the boot sequence or the administration comes back into the common script;
- the build holds two copies of Vue.

`tests/e2e/on-demand-javascript.spec.js` proves the rest in the browser: which files a page asks for,
and that it stands when one does not come.

Over the budget, first ask whether every page needs what was added. Raising the figure is the last
answer, and says why in the test.

## vuedraggable, through its sources

The skills editor imports `vuedraggable/src/vuedraggable`, not `vuedraggable`. The package's entry is a
UMD bundle that asks for Vue with `require()`: the build then held **a second Vue, template compiler
included** — two reactivity systems on a page — and a `new Function()` that the content security
policy had to tolerate. Its sources are ES modules, share the site's Vue and evaluate nothing. The
package is abandoned since 2021, and replacing it is LUMN-90.

## Testing that something is absent

What loads on demand arrives **after** the page's `load` event. An assertion that an overlay is not
there can pass before it had time to come, on a slow network. `expectNoBootSequence()` (`tests/e2e/helpers/boot.js`)
reads the decision instead: the build asks for the styles of the sequence in the head of the page, long before its
file arrives. The rest of the rule: [How a test waits](testing/playwright.md#playwright--how-a-test-waits).
