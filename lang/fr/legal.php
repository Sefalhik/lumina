<?php

return [
    'title' => 'Mentions légales et confidentialité',
    'meta_description' => 'Qui publie ce site, qui l’héberge, et ce qu’il fait des données de ses visiteurs.',

    'kicker' => 'Transparence',
    'intro' => 'Qui publie ce site, qui l’héberge, et ce que deviennent vos données. Il y en a peu, et tout est dit ici.',
    'updated' => 'Dernière mise à jour : :date',
    'authority' => 'Ce texte est rédigé en français. Les autres langues sont des traductions, fournies pour vous aider : en cas de différence, la version française fait foi.',
    'read_french' => 'Lire la version française',

    'summary_heading' => 'En bref',
    'summary' => [
        'tracking' => 'Aucune publicité, aucun pistage',
        'audience' => 'Aucune mesure d’audience',
        'third_party' => 'Aucun contenu chargé depuis un autre site',
        'account' => 'Aucun compte à créer',
    ],

    'contents_label' => 'Sommaire',

    'notice_heading' => 'Mentions légales',

    'publisher_heading' => 'Éditeur',
    'publisher_text' => 'Ce site est personnel. Il est publié à titre non professionnel, sans activité commerciale.',
    'publisher_identity' => 'Comme le prévoit l’article 1-1, II de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique, l’éditeur a communiqué son identité à l’hébergeur du site.',

    'host_heading' => 'Hébergeur',
    'host_text' => 'Le site et ses données sont hébergés en France.',

    'labels' => [
        'name' => 'Nom',
        'contact' => 'Contact',
        'address' => 'Adresse',
        'registration' => 'Immatriculation',
        'phone' => 'Téléphone',
        'website' => 'Site web',
        'what' => 'Ce qui est enregistré',
        'why' => 'Pourquoi',
        'how_long' => 'Combien de temps',
    ],

    'privacy_heading' => 'Confidentialité',

    'records_heading' => 'Ce que le site enregistre',
    'records_text' => 'L’éditeur du site est responsable de ces données. Ce sont des traces techniques, et les messages que vous choisissez d’envoyer.',
    'records' => [
        'server_logs' => [
            'name' => 'Les journaux du serveur',
            'what' => 'À chaque page ou fichier demandé : votre adresse IP, la date et l’heure, l’adresse demandée, la page d’où vous venez et le type de votre navigateur.',
            'why' => 'Comprendre une panne, repérer une attaque.',
            'how_long' => ':days jours.',
        ],
        'security_logs' => [
            'name' => 'Les journaux de sécurité',
            'what' => 'Après plusieurs échecs de connexion à l’administration du site : l’adresse IP d’où viennent les tentatives.',
            'why' => 'Bloquer qui essaie de deviner un mot de passe.',
            'how_long' => ':days jours.',
        ],
        'session' => [
            'name' => 'La session de visite',
            'what' => 'Votre adresse IP, le type de votre navigateur, la dernière page vue et l’heure de votre dernière activité.',
            'why' => 'Faire fonctionner les formulaires du site et les protéger.',
            'how_long' => 'La session expire après :minutes minutes sans activité. Elle est effacée peu après.',
        ],
        'messages' => [
            'name' => 'Les messages que vous m’écrivez',
            'what' => 'Votre adresse e-mail et le contenu de votre message.',
            'why' => 'Vous répondre.',
            'how_long' => 'Le temps de notre échange. Le message est ensuite supprimé.',
        ],
    ],

    'backups_heading' => 'Les sauvegardes',
    'backups_text' => 'Chaque nuit, l’hébergeur copie les fichiers, la base de données et les messages du site, et garde ces copies :days jours. Une donnée effacée du site reste donc un temps dans les sauvegardes. Pour les journaux, la dernière copie disparaît au bout de :total jours environ.',

    'access_heading' => 'Qui y a accès',
    'access_text' => 'L’éditeur du site, et l’hébergeur qui fait fonctionner le serveur. Ces données ne sont ni vendues, ni partagées, ni utilisées pour établir un profil. Elles ne seraient transmises à une autorité que si la loi l’impose.',

    'basis_heading' => 'Ce qui l’autorise',
    'basis_text' => 'L’intérêt légitime de l’éditeur, au sens de l’article 6, paragraphe 1, point f du RGPD : garder le site disponible et sûr, et répondre à qui lui écrit.',

    'browser_heading' => 'Ce que le site garde dans votre navigateur',
    'browser_text' => 'Rien ici ne sert à vous suivre. Ces éléments font fonctionner le site ou retiennent un choix que vous avez fait. La loi ne demande pas de consentement pour eux : c’est pourquoi aucun bandeau ne vous interrompt. Vous pouvez les effacer à tout moment dans les réglages de votre navigateur.',
    'browser' => [
        'session' => 'Reconnaît votre navigateur d’une page à l’autre pendant la visite.',
        'csrf' => 'Empêche un autre site d’envoyer un formulaire à votre place.',
        'theme' => 'Retient le thème que vous avez choisi.',
        'motion' => 'Retient si vous avez arrêté ou relancé les animations.',
        'locale' => 'Retient la langue que vous avez choisie.',
        'boot' => 'Évite de rejouer la séquence de démarrage à chaque page.',
    ],
    'browser_kind' => [
        'cookie' => 'Cookie',
        'local' => 'Stockage local',
        'tab' => 'Stockage de l’onglet',
    ],
    'browser_lifetime' => [
        'cookie' => ':minutes minutes après votre dernière page',
        'local' => 'Jusqu’à ce que vous l’effaciez',
        'tab' => 'Jusqu’à la fermeture de l’onglet',
    ],

    'rights_heading' => 'Vos droits',
    'rights_text' => 'Vous pouvez demander à consulter, corriger ou effacer les données qui vous concernent, à en limiter l’usage, ou vous opposer à leur traitement. La réponse vous parvient en un mois au plus.',
    'rights_hint' => 'Le site ne connaît de ses visiteurs que leur adresse IP. Pour retrouver vos traces, indiquez la vôtre, avec la date et l’heure de votre visite.',
    'rights_contact' => 'Exercer vos droits par e-mail',
    'rights_complaint' => 'Si la réponse ne vous convient pas, vous pouvez adresser une réclamation à la CNIL, l’autorité française de protection des données.',
    'rights_complaint_link' => 'Adresser une réclamation à la CNIL',
];
