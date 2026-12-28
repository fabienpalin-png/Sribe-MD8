<?php
// Copier vers cors.local.php (non versionne) pour restreindre les origines autorisees.
// Par defaut (fichier absent) : toutes les origines (*) sont acceptees.
return [
    'origins' => [
        'https://fabiencloud.duckdns.org',
        'https://arts-vivants.fr',
        'http://127.0.0.1:8108',
    ],
];
