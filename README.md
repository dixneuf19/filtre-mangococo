# Têtes à Mango Coco

Filtre webcam façon Têtes à claques : tes vrais yeux et ta vraie bouche, découpés et collés en direct sur une mangue ou une noix de coco.

Tout tourne dans le navigateur (MediaPipe Face Landmarker, canvas). Aucune image n'est envoyée à un serveur, pas d'IA générative.

## Ce que ça fait

- Webcam ou photo importée, sur une mangue, une coco ou les deux
- 📸 image PNG 1080 × 1350
- 🍍 n'importe quelle photo comme fond, gardée dans le navigateur
- ✋ placement à la main des yeux et de la bouche : glisser pour déplacer, poignée rose pour agrandir et tourner, molette pour la taille ; gardé par fond, « Copier les réglages » donne les lignes pour `config.js`
- 🎬 vidéo du résultat avec le son du micro (MP4 d'environ 10 Mo par minute, converti dans le navigateur si besoin), 60 s max, filtres anti-bruit coupés pour garder la musique

## Lancer en local

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Puis ouvrir http://localhost:8765. La webcam marche sur `localhost` sans HTTPS ; ailleurs, il faut du HTTPS.

## Régler les fruits

Tout est dans [`config.js`](config.js) : position, taille et rotation des yeux et de la bouche pour chaque fruit, plus le style des découpes. Ajouter `?markers` à l'URL affiche une croix rose là où chaque morceau est centré.

Un fond peut porter le visage deux fois, comme le duo : ajouter `leftEye2`, `rightEye2` et `mouth2`.

## Photos des fruits

De vraies photos, sans IA, détourées par masque de couleur. Licence Pixabay : usage libre, crédit facultatif.

- Mangue : [PublicDomainPictures, 2014](https://pixabay.com/photos/mango-fruit-round-tropical-ripe-315999/) (Canon EOS 400D)
- Feuille de manguier : [tamanna_rumee, 2021](https://pixabay.com/photos/fruit-mango-organic-tropical-6793350/) (Canon EOS 100D)
- Coco : [Pudelinchen, 2018](https://pixabay.com/photos/coconut-fruit-palm-fruit-tropical-3528726/) (Panasonic DMC-TZ81)
- Duo : montage de ces photos

## Déploiement

GitHub Pages via `.github/workflows/deploy.yml`, à chaque push sur `main`, sur https://tetaclaque.mangococo.fr (CNAME Cloudflare proxifié vers `dixneuf19.github.io`). Le workflow ajoute l'identifiant du commit aux URL des fichiers (`app.js?v=...`), pour qu'une nouvelle page ne charge pas d'anciens fichiers gardés en cache.

## Fichiers tiers

`vendor/mediapipe/` contient `@mediapipe/tasks-vision` 1.5.0 (bundle ESM et WASM vision) et le modèle `face_landmarker.task` (float16/1), sous licence Apache 2.0 (voir `vendor/mediapipe/LICENSE`).

`vendor/mediabunny/` contient `mediabunny` et `@mediabunny/aac-encoder` 1.66.8 (licence MPL 2.0), chargés seulement au moment de filmer. L'encodeur AAC vient de FFmpeg (LGPL 2.1, voir `vendor/mediabunny/licenses/`).

Firefox sur Android n'a pas d'encodeur vidéo intégré. Là seulement, la conversion utilise le décodeur VP8 de `vendor/ogv/` (ogv.js 1.9.0, MIT, avec libvpx) et l'encodeur de `vendor/h264-mp4-encoder/` (1.0.12, MIT).
