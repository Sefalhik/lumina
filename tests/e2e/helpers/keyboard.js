/**
 * Presses Tab until the element has the focus, as a visitor does, and gives up after that many presses: the test then
 * says where the focus is not (LUMN-109).
 *
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} element
 * @param {number} most
 */
export async function tabTo(page, element, most) {
    const isFocused = () => element.evaluate((node) => node === document.activeElement);
    for (let press = 0; press < most && !(await isFocused()); press++) await page.keyboard.press('Tab');
}
