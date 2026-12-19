<?php

return [

    /*
    | The day the French text of lang/fr/legal.php last changed, shown on the page.
    | LegalTextDateTest fails when the text changes and this date does not.
    */
    'updated_on' => '2026-12-19',

    /*
    | The host, as its own legal notice names it: https://www.alwaysdata.com/fr/mentions-legales/
    | (read on 2026-12-19). Facts, the same in every language: never translated.
    */
    'host' => [
        'name' => 'ALWAYSDATA, SARL',
        'address' => '91 rue du Faubourg Saint-Honoré, 75008 Paris, France',
        'registration' => 'RCS Paris 492 893 490',
        'phone' => '+33 1 84 16 23 40',
        'url' => 'https://www.alwaysdata.com/fr/',
    ],

    /*
    | What the host does with a visitor's traces, outside the application: both are settings of the
    | alwaysdata account, measured on it on 2026-12-19. Change one there, change it here. The backups
    | hold the logs, the database and the mail: see docs/privacy.md.
    */
    'server_log_days' => 30,
    'backup_days' => 30,

    /* Where a visitor complains: the French data protection authority. */
    'complaint_url' => 'https://www.cnil.fr/fr/plaintes',

];
