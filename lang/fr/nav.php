<?php

return [
    'home' => 'Accueil',
    'cv' => 'CV',
    // projects and blog are not rendered while their pages are unfinished (LUMN-104), and kept on
    // purpose in every locale: they come back with their links. UnfinishedPagesTest fails if one
    // disappears.
    'projects' => 'Projets',
    'blog' => 'Blog',

    // Accessible names of the header navigation and of the mobile menu button
    'main_label' => 'Navigation principale',
    'menu' => 'Menu',

    // First stop of the keyboard on every page: goes past the header (WCAG 2.4.1)
    'skip_to_content' => 'Aller au contenu',

    // Authenticated user menu
    'admin_panel' => 'Panneau d\'administration',
    'logout' => 'Déconnexion',
];
