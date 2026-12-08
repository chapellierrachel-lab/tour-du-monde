# Notre tour du monde — Questionnaire 1 : découverte mondiale à l'aveugle

Projet : `TDM-FAMILLE-2027` · Questionnaire : `Q1` · Version de la base : `1.0.0`

## Ce que contient ce dossier

| Fichier | Rôle |
|---|---|
| `index.html` | Le questionnaire pour les participants (lien à envoyer par WhatsApp). |
| `tableau-de-bord.html` | Le tableau de bord d'analyse, séparé (à ne pas envoyer aux participants). |
| `data.js` | La base de données utilisée par l'application (656 propositions). |
| `base-q1.json`, `base-q1.csv` | La même base, exportable indépendamment de l'application. |
| `photos.js` | Manifeste des photos figées (vide au départ, rempli depuis le tableau de bord). |
| `config.js` | Réglage de la sauvegarde en ligne facultative. |
| `common.js`, `app.js`, `dash.js`, `style.css` | Le code. |
| `sauvegarde-en-ligne/apps-script.gs` | Script facultatif pour une sauvegarde automatique dans une Google Sheet. |
| `outils/` | Les fichiers sources de la base et le script qui la génère (identifiants verrouillés). |

## Identifiants permanents

* Chaque proposition a un identifiant `Q1-0001` à `Q1-0656` qui ne change jamais.
* Le fichier `outils/ids.lock.json` mémorise l'identifiant et l'ordre d'affichage de chaque proposition.
  Quand on ajoute des propositions, elles reçoivent les numéros suivants et sont ajoutées à la fin ;
  une proposition retirée garde son numéro réservé (liste `retires`).
* Les participants sont `P1` Rachel, `P2` Cédric, `P3` Angelina, `P4` Matthew.
* Échelle : 0 = Pas du tout, 1 = Un peu, 2 = Beaucoup, 3 = À la folie. Une photo passée n'est **jamais** une réponse 0.

## Format d'un fichier de réponses (`tdm-reponses/1`)

```json
{
  "schema": "tdm-reponses/1", "projet": "TDM-FAMILLE-2027", "questionnaire": "Q1", "version_base": "1.0.0",
  "participant": "P1", "nom": "Rachel", "cree_le": "…", "maj_le": "…",
  "reponses": { "Q1-0042": { "v": 3, "t": "2027-01-05T18:22:10Z", "photo": "Fichier Commons affiché.jpg" } },
  "passees": { "Q1-0043": "2027-01-05T18:22:15Z" },
  "historique": [ { "id": "Q1-0042", "v": 3, "ancien": 1, "t": "…" } ],
  "libres": { "q1": { "question": "…", "texte": "…", "t": "…" } },
  "position": 41, "termine": false
}
```

## Sauvegarde générale du projet (`tdm-projet/1`)

Exportée depuis le tableau de bord (onglet « Sauvegarde et exports »). Elle contient : la base, les photos retenues
et leurs crédits, les réponses des quatre, les analyses, les décisions par pays, les rêves à préserver, les paramètres
du voyage et les instructions de reprise. Pour continuer dans une nouvelle conversation avec Claude, il suffit de lui
transmettre ce fichier.

## Photos

Les photos ne sont pas stockées dans ce dossier : elles sont chargées depuis Wikimedia (Wikipédia et Wikimedia Commons),
sous licences libres, avec l'auteur et la licence affichés en petit sous chaque photo. Pour chaque proposition, l'application
cherche soit l'image principale de l'article Wikipédia du lieu, soit le meilleur résultat d'une recherche précise sur
Commons (format JPEG, au moins 900 pixels, ni carte, ni logo, ni montage).

Avant d'envoyer le lien, ouvrir le tableau de bord → onglet **Photos** → « Chercher toutes les photos manquantes »,
vérifier les vignettes, remplacer celles qui ne conviennent pas, puis « Exporter la sélection (photos.js) » et remplacer
le fichier `photos.js` du site : les quatre participants verront alors exactement les mêmes images.

## Limites connues

* Sans la sauvegarde en ligne, les réponses sont stockées dans le navigateur de chaque téléphone. Elles survivent à la
  fermeture de l'application, mais pas à un effacement des données du navigateur ni à la navigation privée ; sur iPhone,
  Safari peut effacer les données d'un site non visité pendant plusieurs semaines. D'où l'export régulier du fichier JSON.
* Le contenu de `data.js` (noms des lieux) est techniquement lisible par quelqu'un qui inspecte le code de la page.
* Saisons, contraintes et destinations similaires sont indicatives et non vérifiées. Coordonnées approximatives.
