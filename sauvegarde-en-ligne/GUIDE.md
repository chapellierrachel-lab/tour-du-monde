# Activer la sauvegarde en ligne (facultatif, gratuit, environ 10 minutes)

Sans cette étape, chaque téléphone garde ses réponses et chacun envoie son fichier à Rachel.
Avec cette étape, chaque réponse est aussi copiée automatiquement dans une Google Sheet de Rachel.

1. Sur un ordinateur, ouvrir https://sheets.new (compte Google de Rachel) et nommer la feuille « Tour du monde – réponses ».
2. Menu **Extensions → Apps Script**. Effacer le contenu, coller tout le fichier `apps-script.gs`, enregistrer.
3. Bouton **Déployer → Nouveau déploiement** → type **Application Web**.
   * Exécuter en tant que : **moi**
   * Qui a accès : **Tout le monde**
4. Autoriser l'accès quand Google le demande (écran « application non validée » → Paramètres avancés → Accéder).
5. Copier l'adresse qui se termine par `/exec` et l'envoyer à Claude : il la placera dans `config.js` et mettra le site à jour.

Attention : toute personne qui connaît cette adresse `/exec` peut lire les réponses. Ne la partage pas en dehors de la famille.
