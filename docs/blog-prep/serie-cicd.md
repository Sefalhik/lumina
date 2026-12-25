# Série — une chaîne de livraison sur un hébergement mutualisé

Dossier de préparation, ouvert le 2026-12-20. Il ne raconte pas une session : il rassemble ce que les
comptes rendus disent de la CI/CD, dans l'ordre où les décisions ont été prises, et ce qui les a motivées.
Chaque article citera le compte rendu du jour, pas le souvenir qu'on en garde.

## L'angle

Les tutoriels de CI/CD supposent un registre d'images, un cluster et une équipe. Ici, il y a un hébergement
mutualisé, une personne, et un site qui doit tenir sans qu'on le regarde. La question de la série : **que
reste-t-il des bonnes pratiques quand on n'a pas les moyens qu'elles supposent ?** Réponse provisoire :
presque tout, à condition de savoir ce que chaque pratique protège.

Le fil : **un contrôle qui ne peut pas échouer ne contrôle rien.** Il revient à chaque étape, du script à
la sonde, de la sonde au test, du test à celui qui l'écrit.

## L'ordre des décisions, et leurs raisons

| Quand | Décision | Ce qui l'a motivée |
|---|---|---|
| 14/09 | Déployer le candidat avant de le fusionner | quatre défauts invisibles sur un poste de développement |
| 19/09 | Préproduction, validation, production | les statuts JIRA d'août dessinaient déjà ce flux |
| 20/09 | Des sondes extérieures, avant d'automatiser | automatiser un déploiement qu'on ne sait pas vérifier, c'est automatiser la panne |
| 10/10 | Une clé qui ne peut demander que deux choses | la question n'est pas où le secret est rangé, mais ce qu'il permet le jour où il fuit |
| 11/10 | Un répertoire par version, un lien pour les servir | un déploiement sur place sert un mélange des deux versions, et ne laisse rien vers quoi revenir |
| 11/10 | Un tag est une version, et rien d'autre ; numéro par date | un site sans API publique n'a pas de « changement cassant » à annoncer |
| 05/11 | **La première mise en ligne se fait à la main** | la chaîne complète retardait le site sans rien ajouter à sa sécurité |
| 12/12 | Pas de restauration automatique de la base | elle efface ce qui a été écrit depuis la sauvegarde, pour des échecs qui, la plupart du temps, n'ont pas touché la base |
| 12/12 | JIRA n'avance qu'en cas de succès | un statut posé avant la preuve est un mensonge que personne ne nettoie |
| 19/12 | Un incident chez l'hébergeur traité comme une répétition | la préproduction était fermée, ses secrets ne l'étaient pas |
| 20/12 | Le tag se pose à la fin, sans « PR de version » | le débat ci-dessous |

## Le débat du 20 décembre : quand poser le tag ?

Parti d'une remarque de Laurent, devant un menu testé sous un seul navigateur : une passe complète sous
Safari, Chromium et Firefox, au moment de poser un tag.

**Première réponse de l'assistant : trop tard.** Un tag de version est définitif. Si Safari échoue après, le
numéro est brûlé. Il proposait donc de faire ce contrôle dans la « PR de version », prévue en octobre : celle
qu'on fusionne pour décider de livrer.

**L'objection de Laurent.** Il travaille en trunk-based, avec un historique linéaire. Sa chaîne à lui : une
action lancée sur un commit de `main` ; la CI ; si elle est verte, la préproduction ; si les sondes sont
vertes, la bascule ; **puis** le tag. Et rien n'oblige à envoyer ce tag en production : c'est une autre
décision.

**Ce que la confrontation aux références a donné.** Son schéma était le bon, et l'assistant défendait le
ticket plutôt que le geste :

- une PR de version ajoute à `main` un commit qui ne contient qu'un numéro, donc un commit qui n'est pas
  exactement celui qu'on a testé ;
- la documentation de référence du trunk-based décrit, pour les équipes qui livrent souvent, une livraison
  depuis le tronc, avec des numéros par date ou par commit ;
- posé à la fin, le tag change de nature : ce n'est plus une intention, c'est **une preuve**.

**Ce qui a été écarté.** Une branche de release : elle peut toujours être créée après coup, depuis le tag, le
jour où il faut corriger une ancienne version.

**Ce qui reste un compromis, et se dit.** La règle du métier est de construire une fois et de promouvoir le
même paquet. Ici, chaque site reconstruit depuis le même commit et les mêmes fichiers de verrouillage.

Le geste retenu :

1. « Couper une version », sur un commit de `main` figé au départ ;
2. la CI complète, sous trois navigateurs ;
3. la préproduction, puis les sondes ; rouge, retour arrière ;
4. tout est vert : le tag ;
5. « Mettre en production », plus tard, sur un tag choisi, avec une approbation.

## Les articles

1. **« Automatiser quoi, au juste ? »** Les quatre défauts du premier déploiement, et pourquoi les sondes
   sont venues avant le pipeline. La sonde qui vérifiait le mode debug sans jamais pouvoir le voir.
   *Sources : 14/09, 19/09, 20/09.*
2. **« Ce qu'une clé permet, pas où elle est rangée. »** La commande forcée, le commit de fork servi par
   l'adresse du dépôt, la plage de caractères qui change avec la langue. Et la sonde qui a refusé une bonne
   clé, parce que sa doublure avait été inventée. *Sources : 10/10, suite.*
3. **« Deployed, et rien n'avait changé. »** Le lien symbolique, et ce que les tutoriels oublient : le cache
   de PHP continuait à servir l'ancienne version, sans erreur, pour toujours. *Source : 11/10.*
4. **« En bash, l'erreur et le non ont le même visage. »** Une date lue en octal, une comparaison impossible
   lue comme un refus, un script interrompu qui annonce un succès. *Source : 11/10.*
5. **« Qui a choisi les mutations ? »** Aucune survivante, parmi celles que j'avais choisies. Puis toutes
   repérées, et onze tests sur cinquante-sept qui n'avaient jamais échoué. *Sources : 10/10, 19/12, 20/12.*
6. **« Personne ne déploie quand déployer est un geste. »** Deux mois sans déployer, trente-six tickets en
   attente, et pourquoi la première mise en ligne s'est pourtant faite à la main. *Sources : 05/11, 12/12.*
7. **« Le jour où l'hébergeur a été piraté. »** *Source : 19/12. À relire avec soin avant publication.*
8. **« Un numéro de version est une preuve. »** Le débat ci-dessus, en entier. *Source : 20/12.*

Pour chacun : le problème d'abord, l'erreur commise ensuite, la solution en dernier. C'est l'erreur qui fait
l'article ; la solution seule existe déjà ailleurs.

## Avant de publier

- **Attendre que la chaîne existe.** Les articles 1 à 5 racontent du réel. Le 8 décrit une décision : il se
  publie quand elle a servi au moins une fois.
- **Rien qui aide un attaquant**, même si le dépôt est public : pas d'adresse, pas de chemin de compte, pas
  de nom de prestataire au-delà de ce qui est déjà visible.
- **Aucun client reconnaissable** derrière un mauvais exemple.
- **Dire la part de l'assistant.** Le code et les textes ont été écrits à deux. Les décisions citées ici sont
  celles de Laurent, y compris quand l'assistant proposait le contraire.
