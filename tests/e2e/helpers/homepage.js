import { anyLabel, label } from './labels.js';

/** The homepage, as a visitor perceives it (LUMN-109). */

/** The job, said with a pause where two strokes are drawn: whatever it is. @param {import('@playwright/test').Page} page */
export const subtitle = (page) => page.getByRole('heading', { level: 2, name: /^[^/]+, [^/]+$/ });

/** The button that leads to the CV. @param {import('@playwright/test').Page} page */
export const cvButton = (page) =>
    page
        .getByRole('main')
        .getByRole('link')
        .filter({ hasText: label('home.cta_cv') });

/** The profiles beside it. The footer has the same links: these are the ones of the content. @param {import('@playwright/test').Page} page */
export const profiles = (page) => page.getByRole('main').getByRole('link', { name: anyLabel('footer.social_aria') });

/** @param {import('@playwright/test').Page} page @param {'LinkedIn' | 'Mastodon'} network */
export const profile = (page, network) =>
    page.getByRole('main').getByRole('link', { name: label('footer.social_aria', 'fr', { network }) });
