# Têtes à Mango Coco

Filtre webcam façon Têtes à claques : tes vrais yeux et ta vraie bouche, découpés et collés en direct sur une mangue ou une noix de coco.

Tout tourne dans le navigateur (MediaPipe Face Landmarker, canvas). Aucune image n'est envoyée à un serveur, pas d'IA générative.

## Ce que ça fait

- Webcam ou photo importée, mangue ou coco
- 📸 image PNG 1080 × 1350
- 🍍 n'importe quelle photo comme fond, gardée dans le navigateur
- ✋ placement à la main des yeux et de la bouche : glisser pour déplacer, poignée rose pour agrandir et tourner, molette pour la taille ; gardé par fond, « Copier les réglages » donne les lignes pour `config.js`
- 🎬 vidéo du résultat avec le son du micro (MP4 si le navigateur sait, sinon WebM), 60 s max, filtres anti-bruit coupés pour garder la musique

## Lancer en local

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Puis ouvrir http://localhost:8765. La webcam marche sur `localhost` sans HTTPS ; ailleurs, il faut du HTTPS.

## Régler les fruits

Tout est dans [`config.js`](config.js) : position, taille et rotation des yeux et de la bouche pour chaque fruit, plus le style des découpes. Ajouter `?markers` à l'URL affiche une croix rose là où chaque morceau est centré.

Les fruits de `assets/` sont des dessins provisoires : remplacer par de vraies photos (les vôtres, ou Pexels / Pixabay) et changer `image` dans la config.

## Déploiement

GitHub Pages via `.github/workflows/deploy.yml`, à chaque push sur `main`, sur https://tetaclaque.mangococo.fr (CNAME Cloudflare proxifié vers `dixneuf19.github.io`). Le workflow ajoute l'identifiant du commit aux URL des fichiers (`app.js?v=...`), pour qu'une nouvelle page ne charge pas d'anciens fichiers gardés en cache.

## Fichiers tiers

`vendor/mediapipe/` contient `@mediapipe/tasks-vision` 1.5.0 (bundle ESM et WASM vision) et le modèle `face_landmarker.task` (float16/1), sous licence Apache 2.0 (voir `vendor/mediapipe/LICENSE`).
