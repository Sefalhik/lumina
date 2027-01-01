/**
 * A menu that opens when it is asked to, and never because the keyboard went past it (LUMN-112): the four menus of the
 * header, drawn by Blade or by an island.
 *
 * <div data-disclosure class="dropdown">  its button first, then its panel, which has an id
 *
 * DaisyUI opens a `dropdown` as long as the focus is inside. That is what a page without JavaScript keeps. Here, its own
 * classes `dropdown-open` and `dropdown-close` take over, and the button says which of the two it is.
 */

const DISCLOSURE = '[data-disclosure]';

/**
 * @param {{ root: HTMLElement, doc: Document }} where
 * @returns {() => void} how to stop
 */
export function openOnDemand({ root, doc }) {
    const button = root.querySelector(':scope > button');
    const panel = button.nextElementSibling;
    /** The menu this one is unfolded in: on a phone, the languages are in the menu of the header. */
    const around = root.parentElement.closest(DISCLOSURE);
    const listening = new AbortController();
    const { signal } = listening;
    let open;
    let fromKeyboard = false;

    function show(next) {
        open = next;
        button.setAttribute('aria-expanded', String(open));
        root.classList.toggle('dropdown-open', open);
        root.classList.toggle('dropdown-close', !open);
    }

    // For the page without JavaScript: Safari gives the focus to a pressed button only if it has one. Kept, it would take
    // the button out of reach of the pointer once open.
    button.removeAttribute('tabindex');
    button.setAttribute('aria-controls', panel.id);
    // Opened by the focus before this script came: not closed under the visitor.
    show(root.contains(doc.activeElement));

    button.addEventListener('click', () => show(!open), { signal });

    // Pressed elsewhere: closed at once. In the menu around, only when the press is over: this one is unfolded in its
    // flow, and what was pressed would move from under the finger.
    doc.addEventListener(
        'pointerdown',
        ({ target }) => {
            fromKeyboard = false;
            if (!root.contains(target) && !around?.contains(target)) show(false);
        },
        { signal, capture: true },
    );
    doc.addEventListener(
        'click',
        ({ target }) => {
            if (!root.contains(target)) show(false);
        },
        { signal, capture: true },
    );

    // Left by the keyboard. By a pointer, the press above decides; and a window left for another gives no new focus.
    doc.addEventListener('keydown', () => (fromKeyboard = true), { signal, capture: true });
    root.addEventListener(
        'focusout',
        ({ relatedTarget }) => {
            if (fromKeyboard && relatedTarget !== null && !root.contains(relatedTarget)) show(false);
        },
        { signal },
    );

    // One Escape closes one menu, the innermost: `defaultPrevented` tells the others it is done.
    doc.addEventListener(
        'keydown',
        (event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || !open) return;
            if (panel.querySelector(`${DISCLOSURE} > [aria-expanded="true"]`) !== null) return;
            event.preventDefault();
            show(false);
            button.focus();
        },
        { signal },
    );

    return () => listening.abort();
}
