<?php

return [
    // Layout
    'title_default' => 'Admin',
    'brand_suffix' => 'Admin',
    'view_site' => '‹ Voir le site',
    'logout' => 'Déconnexion',

    // Dashboard view
    'dashboard_page_title' => 'Tableau de bord — Admin',
    'dashboard_subtitle' => 'Panneau de contrôle',
    'dashboard_heading' => 'Tableau de bord',

    // Dashboard
    'quick_access' => 'Accès rapide',

    // Homepage CMS
    'homepage_nav' => 'Page d\'accueil',
    'homepage_edit_title' => 'Page d\'accueil — Édition',
    'homepage_edit_subtitle' => 'Contenu éditorial',
    'homepage_edit_heading' => 'Éditer la page d\'accueil',
    'homepage_field_tagline' => 'Accroche',
    'homepage_field_subtitle' => 'Sous-titre',
    'homepage_field_bio' => 'Bio',
    'homepage_field_meta_description' => 'Meta description (SEO, 160 car. max)',
    'homepage_field_skills' => 'Stack & expertise (catégories + technos)',
    'skills_invalid_json' => 'Le champ skills contient un JSON invalide.',
    'skills_invalid_icon' => 'La catégorie n°:n utilise un glyphe non autorisé.',
    'skills_category_name_required' => 'La catégorie n°:n doit avoir un nom.',
    'skills_tech_name_required' => 'La techno n°:t de la catégorie n°:n ne peut pas être vide.',
    'homepage_save' => 'Enregistrer',
    'homepage_preview' => 'Aperçu sur le site',
    'homepage_saved' => 'Contenu sauvegardé.',

    // Site identity CMS
    'identity_nav' => 'Identité du site',
    'identity_edit_title' => 'Identité du site — Édition',
    'identity_edit_subtitle' => 'Coordonnées & profils publics',
    'identity_edit_heading' => 'Éditer l\'identité du site',
    'identity_field_full_name' => 'Nom complet',
    'identity_field_job_title' => 'Intitulé de poste',
    'identity_field_contact_email' => 'Adresse de contact',
    'identity_field_github' => 'Profil GitHub',
    'identity_field_linkedin' => 'Profil LinkedIn',
    'identity_field_mastodon' => 'Profil Mastodon',
    'identity_hint_optional' => 'Facultatif — laisser vide pour ne pas l\'afficher.',
    'identity_hint_job_title' => 'Doit être identique sur le site, GitHub et LinkedIn.',
    'identity_save' => 'Enregistrer',
    'identity_saved' => 'Identité sauvegardée.',
    'identity_url_invalid' => 'Cette adresse n\'est pas une URL valide.',
    'identity_url_requires_https' => 'Cette adresse doit être une URL valide en https.',
    'identity_url_wrong_host' => 'Cette URL doit pointer vers :host.',
    'identity_url_bad_shape' => 'Cette URL doit désigner un profil, par exemple :example',

    // Dashboard status cards
    'card_status_label' => 'Statut',
    'card_status_value' => '◈ Système en ligne',
    'card_operator_label' => 'Opérateur',
    'card_security_label' => 'Sécurité',
    'card_security_value' => '◈ 2FA actif',

    // Experiences — CV professional timeline
    'experience_nav' => 'Parcours professionnel',
    'experience_index_title' => 'Parcours professionnel',
    'experience_index_subtitle' => 'Contenu public / CV',
    'experience_index_heading' => 'Parcours professionnel',
    'experience_create' => 'Ajouter une expérience',
    'experience_edit_heading' => 'Modifier une expérience',
    'experience_create_heading' => 'Nouvelle expérience',
    'experience_empty' => 'Aucune expérience enregistrée.',

    'experience_field_employer' => 'Employeur',
    'experience_field_job_title' => 'Intitulé de poste',
    'experience_field_location' => 'Lieu',
    'experience_field_slug' => 'Identifiant',
    'experience_field_started_at' => 'Date de début',
    'experience_field_ended_at' => 'Date de fin',
    'experience_field_description' => 'Description',
    'experience_field_achievements' => 'Réalisations',

    'experience_hint_job_title' => 'En anglais, la langue du métier : il s’affiche tel quel dans toutes les langues.',
    'experience_hint_slug' => 'Ce qui désigne ce poste d’un environnement à l’autre : il ne doit plus changer ensuite. Laissé vide, il est proposé d’après l’employeur et l’année de début.',
    'experience_hint_ended_at' => 'Laisser vide si le poste est toujours occupé.',

    'experience_save' => 'Enregistrer',
    'experience_delete' => 'Supprimer',
    'experience_back' => 'Retour à la liste',

    'experience_created' => 'Expérience ajoutée.',
    'experience_updated' => 'Expérience mise à jour.',
    'experience_deleted' => 'Expérience supprimée.',
    'experience_slug_format' => 'L’identifiant ne contient que des minuscules sans accent et des chiffres, séparés par des tirets.',
    'experience_slug_taken' => 'Un autre poste porte déjà cet identifiant.',
    'experience_end_before_start' => 'La date de fin ne peut pas précéder la date de début.',
];
