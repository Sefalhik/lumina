import { label } from './labels.js';

/**
 * Every page a visitor can open, each with a text it says: one that said nothing would please a test that looks for
 * faults. tests/Feature/Http/ListenedPagesTest.php fails when a route is missing here.
 */
export const PUBLIC_PAGES = [
    ['/fr/', label('home.skills_heading')],
    ['/fr/cv', label('cv.heading')],
    ['/fr/login', label('auth.login_label_email')],
    ['/fr/legal', label('legal.title')],
    ['/fr/projects', 'Coming soon'],
    ['/fr/blog', 'Coming soon'],
    ['/fr/blog/a-post', 'Coming soon'],
    // The positions a deployment ships, employers in capitals included.
    ['/e2e/shipped-cv/fr', label('cv.heading')],
];

/** They hold no island, and wait for none. */
export const ERROR_PAGES = [
    ['/e2e/error/404/fr', label('errors.404')],
    ['/e2e/error/500/fr', label('errors.500')],
    ['/e2e/error/503/fr', label('errors.503')],
];
