/**
 * The islands of a page (LUMN-126): which ones it holds, and what it downloads for them.
 *
 * An island whose element is not on the page, or whose `when` says no, is never loaded: its
 * `load` is where its code is asked for. The others are loaded and mounted on their own, so that
 * one that cannot be had — a file lost on the network — takes none of the others with it.
 *
 * @typedef {object} Island
 * @property {string} id                                 the id of the element Blade leaves for it
 * @property {() => object | Promise<object>} load       its component
 * @property {() => boolean} [when]                      whether it has anything to do on this page
 * @property {(dataset: DOMStringMap) => object} [props] its props, from the element's data attributes
 */

/**
 * @param {object} page
 * @param {{ getElementById: (id: string) => HTMLElement | null }} page.doc
 * @param {Island[]} page.islands
 * @param {(component: object, props: object | undefined, el: HTMLElement) => void | Promise<void>} page.mount
 * @returns {Promise<void>[]} one promise per island loaded. A failure is left to reject: the browser
 *   reports it, as it did when every island came with the page's own script
 */
export function mountIslands({ doc, islands, mount }) {
    return islands
        .map((island) => ({ ...island, el: doc.getElementById(island.id) }))
        .filter(({ el, when }) => el !== null && (when === undefined || when()))
        .map(async ({ el, load, props }) => mount(await load(), props?.(el.dataset), el));
}
