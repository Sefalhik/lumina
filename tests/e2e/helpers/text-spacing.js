/**
 * What a page must bear when a visitor spreads its text (WCAG 1.4.12), and whether it does.
 */

/**
 * As a visitor who needs it does, with a style of their own: the spacing WCAG 1.4.12 asks a page to bear.
 *
 * @param {import('@playwright/test').Page} page
 */
export const spreadTheText = (page) =>
    page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(
            '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }',
        );
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });

/**
 * Whatever is drawn beyond the sides of the screen, text or box: a hidden overflow would cut it without a scrollbar.
 * A text is measured by itself, since a word too long comes out of a box that stays where it was. What is written for
 * screen readers alone is drawn nowhere.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} within  the parts of the page to look at
 * @returns {Promise<string[]>} in words; nothing when it holds
 */
export const offScreen = (page, within) =>
    page.evaluate((parts) => {
        const width = document.documentElement.clientWidth;
        const beyond = (rects) =>
            [...rects].some(({ left, right }) => right > left && (right > width + 1 || left < -1));
        const textsOf = (element) =>
            [...element.childNodes]
                .filter((node) => node.nodeType === Node.TEXT_NODE && node.data.trim() !== '')
                .flatMap((node) => {
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    return [...range.getClientRects()];
                });

        return [...document.querySelectorAll(parts)]
            .flatMap((part) => [...part.querySelectorAll('*')])
            .filter((element) => element.checkVisibility() && !element.closest('.sr-only'))
            .filter((element) => beyond([element.getBoundingClientRect(), ...textsOf(element)]))
            .map(
                (element) =>
                    `off screen: ${element.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) || element.outerHTML.slice(0, 80)}`,
            );
    }, within);
