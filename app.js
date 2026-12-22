import { FaceLandmarker, FilesetResolver } from "./vendor/mediapipe/vision_bundle.mjs";
import { FRUITS, STYLE } from "./config.js";

// Indices du maillage MediaPipe Face Landmarker (478 points).
// "Droit" et "gauche" sont ceux de la personne filmée.
const OEIL_DROIT = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const OEIL_GAUCHE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const LEVRES = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

// Taille au repos d'un morceau, par rapport à l'écart entre les deux yeux
const TAILLE_REPOS = { oeil: 0.48, bouche: 0.8 };
const RAPPORT_SORTIE = 5 / 4; // portrait façon Insta, 1080 x 1350

// Les trois morceaux, avec la hauteur de leur cadre de placement (par rapport à la largeur)
const MORCEAUX = [
  { cle: "bouche", taille: TAILLE_REPOS.bouche, hauteur: 0.45, graine: 3 },
  { cle: "oeilGauche", taille: TAILLE_REPOS.oeil, hauteur: 0.5, graine: 1 },
  { cle: "oeilDroit", taille: TAILLE_REPOS.oeil, hauteur: 0.5, graine: 2 },
];
const CLE_REGLAGES = "mangococo-reglages";
const CLE_FOND = "mangococo-fond";

const $ = (id) => document.getElementById(id);
const canvas = $("sortie");
const ctx = canvas.getContext("2d");
const video = $("video");
const message = $("message");
const btnFruit = $("btn-fruit");
const btnWebcam = $("btn-webcam");
const btnEnregistrer = $("btn-enregistrer");
const fichier = $("fichier");
const btnVideo = $("btn-video");
const rec = $("rec");
const recTemps = $("rec-temps");
const btnPlacer = $("btn-placer");
const fichierFond = $("fichier-fond");
const edition = $("edition");
const btnReinitialiser = $("btn-reinitialiser");
const btnCopier = $("btn-copier");
const btnRetirerFond = $("btn-retirer-fond");
const reperes = new URLSearchParams(location.search).has("reperes");

const etat = {
  detecteur: null,
  mode: "webcam", // ou "photo"
  source: null, // HTMLVideoElement ou HTMLImageElement
  flux: null,
  points: null, // points lissés, en pixels de la source
  dernierTemps: -1,
  fruit: 0,
  fonds: [...FRUITS], // les fruits, plus le fond perso s'il y en a un
  images: new Map(),
  reglages: lireStockage(CLE_REGLAGES) ?? {}, // déplacements faits à la main, par fond
  edition: false,
  selection: null, // clé du morceau sélectionné en mode placement
  glisse: null,
  rect: null, // où le fond est dessiné, en pixels du canvas
};

canvas.width = STYLE.largeurMax;
canvas.height = Math.round(STYLE.largeurMax * RAPPORT_SORTIE);

function dire(texte) {
  message.textContent = texte;
}

// Bruit stable par point, pour que les coups de ciseaux ne tremblent pas
function bruit(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function chargerImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image introuvable : ${src}`));
    img.src = src;
  });
}

async function creerDetecteur() {
  const fileset = await FilesetResolver.forVisionTasks("vendor/mediapipe/wasm");
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: "vendor/mediapipe/models/face_landmarker.task", delegate },
    runningMode: "VIDEO",
    numFaces: 1,
  });
  try {
    return await FaceLandmarker.createFromOptions(fileset, options("GPU"));
  } catch (e) {
    console.warn("GPU indisponible, passage au CPU", e);
    return await FaceLandmarker.createFromOptions(fileset, options("CPU"));
  }
}

function dimensionsSource(source) {
  return source instanceof HTMLVideoElement
    ? [source.videoWidth, source.videoHeight]
    : [source.naturalWidth, source.naturalHeight];
}

function retenirPoints(landmarks, lisser) {
  if (!landmarks) {
    etat.points = null;
    return;
  }
  const [w, h] = dimensionsSource(etat.source);
  const a = lisser && etat.points ? STYLE.lissage : 0;
  const neufs = landmarks.map((p, i) => {
    const x = p.x * w;
    const y = p.y * h;
    if (!a) return { x, y };
    const ancien = etat.points[i];
    return { x: ancien.x * a + x * (1 - a), y: ancien.y * a + y * (1 - a) };
  });
  etat.points = neufs;
}

// ---------- Sources : webcam et photo ----------

async function demarrerWebcam() {
  if (!navigator.mediaDevices?.getUserMedia) {
    dire("Webcam indisponible ici (il faut du HTTPS). Importe une photo.");
    return;
  }
  dire("Autorise la webcam…");
  try {
    etat.flux = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (e) {
    console.warn(e);
    dire("Webcam refusée ou absente. Importe une photo à la place.");
    return;
  }
  video.srcObject = etat.flux;
  await video.play();
  if (etat.detecteur) await etat.detecteur.setOptions({ runningMode: "VIDEO" });
  etat.mode = "webcam";
  etat.source = video;
  etat.points = null;
  etat.dernierTemps = -1;
  video.classList.remove("cache");
  btnWebcam.hidden = true;
  dire("");
}

function arreterWebcam() {
  etat.flux?.getTracks().forEach((t) => t.stop());
  etat.flux = null;
  video.srcObject = null;
  video.classList.add("cache");
}

async function utiliserPhoto(file) {
  const url = URL.createObjectURL(file);
  let img;
  try {
    img = await chargerImage(url);
  } catch {
    dire("Impossible de lire cette image.");
    return;
  } finally {
    URL.revokeObjectURL(url);
  }
  arreterWebcam();
  etat.mode = "photo";
  etat.source = img;
  btnWebcam.hidden = false;
  await detecterPhoto();
}

async function detecterPhoto() {
  if (!etat.detecteur || etat.mode !== "photo") return;
  await etat.detecteur.setOptions({ runningMode: "IMAGE" });
  const res = etat.detecteur.detect(etat.source);
  retenirPoints(res.faceLandmarks[0], false);
  dire(etat.points ? "" : "Pas de visage trouvé sur cette photo.");
}

// ---------- Dessin ----------

function centre(indices) {
  let x = 0;
  let y = 0;
  for (const i of indices) {
    x += etat.points[i].x;
    y += etat.points[i].y;
  }
  return { x: x / indices.length, y: y / indices.length };
}

// Un fruit tient dans le cadre avec une marge, une photo perso remplit tout le cadre
function rectangleFruit(img, couvrir) {
  const marge = couvrir ? 0 : 0.04;
  const W = canvas.width * (1 - 2 * marge);
  const H = canvas.height * (1 - 2 * marge);
  const echelle = (couvrir ? Math.max : Math.min)(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * echelle;
  const h = img.naturalHeight * echelle;
  return { x: (canvas.width - w) / 2, y: (canvas.height - h) / 2, w, h };
}

// Colle un morceau de visage (oeil ou bouche) sur le fruit.
function collerMorceau({ indices, reglage, rect, inclinaison, ecartYeux, miroir, taille, graine }) {
  const c = centre(indices);
  const cos = Math.cos(-inclinaison);
  const sin = Math.sin(-inclinaison);
  const [mx, my] = reglage.marge ?? [1, 1];

  // Contour dans un repère local, tête redressée, centré sur le morceau
  const contour = indices.map((i, k) => {
    const dx = etat.points[i].x - c.x;
    const dy = etat.points[i].y - c.y;
    const j = 1 + STYLE.ciseaux * bruit(graine * 100 + k);
    return {
      x: (dx * cos - dy * sin) * mx * j,
      y: (dx * sin + dy * cos) * my * j,
    };
  });

  const s = (reglage.largeur * rect.w) / (taille * ecartYeux);
  const inclinaisonEcran = miroir ? -inclinaison : inclinaison;
  const rotation = (reglage.rotation * Math.PI) / 180 + (STYLE.suivreTete ? inclinaisonEcran : 0);

  const chemin = new Path2D();
  contour.forEach((p, k) => (k ? chemin.lineTo(p.x, p.y) : chemin.moveTo(p.x, p.y)));
  chemin.closePath();

  ctx.save();
  ctx.translate(rect.x + reglage.x * rect.w, rect.y + reglage.y * rect.h);
  ctx.rotate(rotation);
  ctx.scale(miroir ? -s : s, s);

  // Bord blanc de découpe, avec une ombre de papier collé
  ctx.save();
  if (STYLE.ombre) {
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 7;
  }
  ctx.fillStyle = STYLE.couleurBord;
  ctx.strokeStyle = STYLE.couleurBord;
  ctx.lineJoin = "miter";
  ctx.lineWidth = (2 * STYLE.bord) / s;
  ctx.stroke(chemin);
  ctx.fill(chemin);
  ctx.restore();

  // Les vrais pixels, découpés
  ctx.clip(chemin);
  ctx.rotate(-inclinaison);
  ctx.translate(-c.x, -c.y);
  ctx.drawImage(etat.source, 0, 0);
  ctx.restore();
}

function dessinerRepere(x, y) {
  ctx.save();
  ctx.strokeStyle = "#ff00aa";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 20, y);
  ctx.lineTo(x + 20, y);
  ctx.moveTo(x, y - 20);
  ctx.lineTo(x, y + 20);
  ctx.stroke();
  ctx.restore();
}

function fondActuel() {
  return etat.fonds[etat.fruit];
}

// Réglage d'un morceau : celui fait à la main s'il existe, sinon celui de config.js
function reglage(fruit, cle) {
  return { ...fruit[cle], ...etat.reglages[fruit.id]?.[cle] };
}

function dessiner() {
  const fruit = fondActuel();
  const img = etat.images.get(fruit.id);
  ctx.fillStyle = fruit.fond;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!img) return;
  const rect = rectangleFruit(img, fruit.perso);
  etat.rect = rect;
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);

  if (etat.points && etat.source) {
    const miroir = etat.mode === "webcam";
    const droit = centre(OEIL_DROIT);
    const gauche = centre(OEIL_GAUCHE);
    const inclinaison = Math.atan2(gauche.y - droit.y, gauche.x - droit.x);
    const ecartYeux = Math.hypot(gauche.x - droit.x, gauche.y - droit.y);
    const commun = { rect, inclinaison, ecartYeux, miroir };
    // En miroir, l'oeil gauche de la personne apparaît à gauche de l'écran
    const [oeilEcranGauche, oeilEcranDroit] = miroir ? [OEIL_GAUCHE, OEIL_DROIT] : [OEIL_DROIT, OEIL_GAUCHE];
    const indices = { bouche: LEVRES, oeilGauche: oeilEcranGauche, oeilDroit: oeilEcranDroit };
    for (const m of MORCEAUX) {
      collerMorceau({ ...commun, indices: indices[m.cle], reglage: reglage(fruit, m.cle), taille: m.taille, graine: m.graine });
    }
  }

  if (etat.edition) dessinerCadres(fruit, rect);
  if (reperes) {
    for (const m of MORCEAUX) {
      const r = reglage(fruit, m.cle);
      dessinerRepere(rect.x + r.x * rect.w, rect.y + r.y * rect.h);
    }
  }
}

function boucle() {
  if (etat.detecteur && etat.mode === "webcam" && video.readyState >= 2 && video.currentTime !== etat.dernierTemps) {
    etat.dernierTemps = video.currentTime;
    const res = etat.detecteur.detectForVideo(video, performance.now());
    retenirPoints(res.faceLandmarks[0], true);
    if (!message.textContent || message.dataset.visage) {
      message.dataset.visage = etat.points ? "" : "1";
      dire(etat.points ? "" : "Montre ton visage à la caméra 👀");
    }
  }
  dessiner();
  requestAnimationFrame(boucle);
}

// ---------- Boutons ----------

function majBoutonFruit() {
  const suivant = etat.fonds[(etat.fruit + 1) % etat.fonds.length];
  const nom = suivant.perso ? "ton fond" : `la ${suivant.nom.toLowerCase()}`;
  btnFruit.textContent = `${suivant.emoji} Passer à ${nom}`;
  btnFruit.hidden = etat.fonds.length < 2;
  btnRetirerFond.hidden = !fondActuel().perso;
}

function choisirFond(index) {
  etat.fruit = index;
  etat.selection = null;
  majBoutonFruit();
}

btnFruit.addEventListener("click", () => choisirFond((etat.fruit + 1) % etat.fonds.length));

btnWebcam.addEventListener("click", () => demarrerWebcam());

fichier.addEventListener("change", () => {
  const f = fichier.files?.[0];
  if (f) utiliserPhoto(f);
  fichier.value = "";
});

function nomFichier(extension) {
  const date = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `mango-coco-${fondActuel().id}-${date}.${extension}`;
}

// Sur téléphone, ouvre le menu de partage (Enregistrer, Insta, WhatsApp…).
// Ailleurs, télécharge le fichier.
async function partagerOuTelecharger(blob, nom) {
  const file = new File([blob], nom, { type: blob.type });
  const mobile = matchMedia("(pointer: coarse)").matches;
  if (mobile && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Têtes à Mango Coco" });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

btnEnregistrer.addEventListener("click", () => {
  // Pas de cadres de placement dans l'image
  if (etat.edition) {
    basculerEdition(false);
    dessiner();
  }
  canvas.toBlob((blob) => blob && partagerOuTelecharger(blob, nomFichier("png")), "image/png");
});

// ---------- Vidéo avec le son ----------

// MP4 d'abord : c'est ce qu'Instagram et les téléphones lisent partout.
const FORMATS_VIDEO = [
  ["video/mp4;codecs=avc1,mp4a.40.2", "mp4"],
  ["video/mp4", "mp4"],
  ["video/webm;codecs=vp9,opus", "webm"],
  ["video/webm;codecs=vp8,opus", "webm"],
  ["video/webm", "webm"],
];

const tournage = { enregistreur: null, micro: null, morceaux: [], debut: 0, minuteur: null };

async function demarrerVideo() {
  if (!window.MediaRecorder || !canvas.captureStream) {
    dire("Ce navigateur ne sait pas filmer. Essaie Chrome, Firefox ou Safari récent.");
    return;
  }
  const format = FORMATS_VIDEO.find(([type]) => MediaRecorder.isTypeSupported(type));
  if (!format) {
    dire("Aucun format vidéo disponible dans ce navigateur.");
    return;
  }

  if (etat.edition) basculerEdition(false);
  btnVideo.disabled = true;
  try {
    // Réglages pour de la musique : pas de filtre anti-bruit qui mange les cuivres
    tournage.micro = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
  } catch (e) {
    console.warn(e);
    tournage.micro = null;
    dire("Micro refusé : la vidéo sera muette.");
  }

  const flux = canvas.captureStream(30);
  tournage.micro?.getAudioTracks().forEach((piste) => flux.addTrack(piste));

  const [type, extension] = format;
  const enregistreur = new MediaRecorder(flux, { mimeType: type, videoBitsPerSecond: STYLE.debitVideo });
  tournage.enregistreur = enregistreur;
  tournage.morceaux = [];
  enregistreur.ondataavailable = (e) => e.data.size && tournage.morceaux.push(e.data);
  enregistreur.onstop = () => {
    flux.getTracks().forEach((piste) => piste.stop());
    const blob = new Blob(tournage.morceaux, { type: type.split(";")[0] });
    tournage.morceaux = [];
    if (blob.size) partagerOuTelecharger(blob, nomFichier(extension));
  };
  enregistreur.start(1000);

  tournage.debut = performance.now();
  tournage.minuteur = setInterval(majChrono, 250);
  majChrono();
  rec.hidden = false;
  btnVideo.textContent = "⏹️ Arrêter le film";
  btnVideo.classList.add("en-cours");
  btnVideo.disabled = false;
}

function arreterVideo() {
  clearInterval(tournage.minuteur);
  tournage.enregistreur?.state === "recording" && tournage.enregistreur.stop();
  tournage.enregistreur = null;
  tournage.micro = null;
  rec.hidden = true;
  btnVideo.textContent = "🎬 Filmer avec le son";
  btnVideo.classList.remove("en-cours");
}

function majChrono() {
  const secondes = Math.floor((performance.now() - tournage.debut) / 1000);
  recTemps.textContent = `${Math.floor(secondes / 60)}:${String(secondes % 60).padStart(2, "0")}`;
  if (secondes >= STYLE.dureeMaxVideo) arreterVideo();
}

btnVideo.addEventListener("click", () => (tournage.enregistreur ? arreterVideo() : demarrerVideo()));

// ---------- Fond perso et placement à la main ----------

// Tout reste dans le navigateur (localStorage), rien n'est envoyé.
function lireStockage(cle) {
  try {
    return JSON.parse(localStorage.getItem(cle));
  } catch {
    return null;
  }
}

function ecrireStockage(cle, valeur) {
  try {
    localStorage.setItem(cle, JSON.stringify(valeur));
    return true;
  } catch (e) {
    console.warn("Stockage impossible", e);
    return false;
  }
}

async function ajouterFondPerso(dataUrl) {
  const img = await chargerImage(dataUrl);
  // Positions de départ : celles de la coco, à ajuster ensuite à la main
  const modele = FRUITS.find((f) => f.id === "coco") ?? FRUITS[0];
  const fond = { ...modele, id: "perso", nom: "Mon fond", emoji: "🍍", image: dataUrl, fond: "#000", perso: true };
  etat.images.set("perso", img);
  etat.fonds = [...FRUITS, fond];
  return etat.fonds.length - 1;
}

// Réduit la photo pour qu'elle tienne dans le localStorage (quelques Mo au plus)
async function reduirePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await chargerImage(url);
    const echelle = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * echelle);
    c.height = Math.round(img.naturalHeight * echelle);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

fichierFond.addEventListener("change", async () => {
  const f = fichierFond.files?.[0];
  fichierFond.value = "";
  if (!f) return;
  let dataUrl;
  try {
    dataUrl = await reduirePhoto(f);
  } catch {
    dire("Impossible de lire cette image.");
    return;
  }
  const index = await ajouterFondPerso(dataUrl);
  const sauve = ecrireStockage(CLE_FOND, { image: dataUrl });
  choisirFond(index);
  basculerEdition(true);
  dire(sauve ? "Place les yeux et la bouche sur ton fond ✋" : "Fond chargé, mais trop gros pour être gardé après rechargement.");
});

btnRetirerFond.addEventListener("click", () => {
  localStorage.removeItem(CLE_FOND);
  delete etat.reglages.perso;
  ecrireStockage(CLE_REGLAGES, etat.reglages);
  etat.images.delete("perso");
  etat.fonds = [...FRUITS];
  choisirFond(0);
});

function basculerEdition(actif = !etat.edition) {
  etat.edition = actif;
  etat.selection = null;
  edition.hidden = !actif;
  btnPlacer.setAttribute("aria-pressed", String(actif));
  btnPlacer.textContent = actif ? "✅ Placement terminé" : "✋ Placer yeux et bouche";
  canvas.classList.toggle("edition-active", actif);
}

btnPlacer.addEventListener("click", () => basculerEdition());

btnReinitialiser.addEventListener("click", () => {
  delete etat.reglages[fondActuel().id];
  ecrireStockage(CLE_REGLAGES, etat.reglages);
});

btnCopier.addEventListener("click", async () => {
  const fruit = fondActuel();
  const arrondi = (v) => Math.round(v * 1000) / 1000;
  const lignes = MORCEAUX.map(({ cle }) => {
    const r = reglage(fruit, cle);
    return `    ${cle}: { x: ${arrondi(r.x)}, y: ${arrondi(r.y)}, largeur: ${arrondi(r.largeur)}, rotation: ${Math.round(r.rotation)}, marge: [${r.marge.join(", ")}] },`;
  }).join("\n");
  try {
    await navigator.clipboard.writeText(lignes);
    dire("Réglages copiés : colle-les dans config.js 📋");
  } catch {
    console.log(lignes);
    dire("Copie impossible ici : les réglages sont dans la console.");
  }
});

// Géométrie d'un morceau sur le canvas : centre, demi-largeur, angle, poignée
function geometrie(fruit, cle, rect) {
  const r = reglage(fruit, cle);
  const angle = (r.rotation * Math.PI) / 180;
  // Le cadre suit la découpe visible, marge comprise
  const demi = ((r.marge?.[0] ?? 1) * r.largeur * rect.w) / 2;
  const cx = rect.x + r.x * rect.w;
  const cy = rect.y + r.y * rect.h;
  return { cx, cy, demi, angle, px: cx + Math.cos(angle) * demi, py: cy + Math.sin(angle) * demi };
}

function dessinerCadres(fruit, rect) {
  const pixel = canvas.width / canvas.getBoundingClientRect().width || 1;
  for (const m of MORCEAUX) {
    const g = geometrie(fruit, m.cle, rect);
    const choisi = etat.selection === m.cle;
    ctx.save();
    ctx.translate(g.cx, g.cy);
    ctx.rotate(g.angle);
    ctx.strokeStyle = choisi ? "#ff1f9a" : "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3 * pixel;
    ctx.setLineDash(choisi ? [] : [10 * pixel, 8 * pixel]);
    ctx.beginPath();
    ctx.ellipse(0, 0, g.demi, g.demi * m.hauteur, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (choisi) {
      ctx.save();
      ctx.fillStyle = "#ff1f9a";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3 * pixel;
      ctx.beginPath();
      ctx.arc(g.px, g.py, 14 * pixel, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

function pointCanvas(e) {
  const b = canvas.getBoundingClientRect();
  return { x: ((e.clientX - b.left) / b.width) * canvas.width, y: ((e.clientY - b.top) / b.height) * canvas.height };
}

function modifierReglage(cle, changements) {
  const id = fondActuel().id;
  etat.reglages[id] ??= {};
  etat.reglages[id][cle] = { ...etat.reglages[id][cle], ...changements };
}

canvas.addEventListener("pointerdown", (e) => {
  if (!etat.edition || !etat.rect) return;
  const p = pointCanvas(e);
  const fruit = fondActuel();
  const pixel = canvas.width / canvas.getBoundingClientRect().width;

  if (etat.selection) {
    const g = geometrie(fruit, etat.selection, etat.rect);
    if (Math.hypot(p.x - g.px, p.y - g.py) < 28 * pixel) {
      etat.glisse = { type: "poignee", cle: etat.selection };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
  }
  // Le morceau le plus haut d'abord (les yeux sont dessinés après la bouche)
  const touche = [...MORCEAUX].reverse().find((m) => {
    const g = geometrie(fruit, m.cle, etat.rect);
    const cos = Math.cos(-g.angle);
    const sin = Math.sin(-g.angle);
    const dx = p.x - g.cx;
    const dy = p.y - g.cy;
    const u = (dx * cos - dy * sin) / g.demi;
    const v = (dx * sin + dy * cos) / Math.max(g.demi * m.hauteur, 20 * pixel);
    return u * u + v * v <= 1.2;
  });
  etat.selection = touche?.cle ?? null;
  if (touche) {
    const g = geometrie(fruit, touche.cle, etat.rect);
    etat.glisse = { type: "deplacer", cle: touche.cle, dx: p.x - g.cx, dy: p.y - g.cy };
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener("pointermove", (e) => {
  const glisse = etat.glisse;
  if (!glisse || !etat.rect) return;
  const p = pointCanvas(e);
  const rect = etat.rect;
  if (glisse.type === "deplacer") {
    modifierReglage(glisse.cle, {
      x: (p.x - glisse.dx - rect.x) / rect.w,
      y: (p.y - glisse.dy - rect.y) / rect.h,
    });
  } else {
    const r = reglage(fondActuel(), glisse.cle);
    const g = geometrie(fondActuel(), glisse.cle, rect);
    const vx = p.x - g.cx;
    const vy = p.y - g.cy;
    modifierReglage(glisse.cle, {
      largeur: Math.min(1.5, Math.max(0.04, (2 * Math.hypot(vx, vy)) / ((r.marge?.[0] ?? 1) * rect.w))),
      rotation: (Math.atan2(vy, vx) * 180) / Math.PI,
    });
  }
});

function finirGlisse() {
  if (!etat.glisse) return;
  etat.glisse = null;
  ecrireStockage(CLE_REGLAGES, etat.reglages);
}
canvas.addEventListener("pointerup", finirGlisse);
canvas.addEventListener("pointercancel", finirGlisse);

// Molette : agrandir ou rétrécir le morceau sélectionné
canvas.addEventListener(
  "wheel",
  (e) => {
    if (!etat.edition || !etat.selection) return;
    e.preventDefault();
    const r = reglage(fondActuel(), etat.selection);
    modifierReglage(etat.selection, { largeur: Math.min(1.5, Math.max(0.04, r.largeur * Math.exp(-e.deltaY * 0.001))) });
    ecrireStockage(CLE_REGLAGES, etat.reglages);
  },
  { passive: false },
);

// ---------- Démarrage ----------

async function demarrer() {
  await Promise.all(
    FRUITS.map(async (f) => etat.images.set(f.id, await chargerImage(f.image))),
  );
  const fondSauve = lireStockage(CLE_FOND);
  if (fondSauve) {
    try {
      await ajouterFondPerso(fondSauve.image);
    } catch {
      localStorage.removeItem(CLE_FOND);
    }
  }
  majBoutonFruit();
  requestAnimationFrame(boucle);
  const webcam = demarrerWebcam();
  try {
    etat.detecteur = await creerDetecteur();
  } catch (e) {
    console.error(e);
    dire("Le détecteur de visage n'a pas pu se charger.");
    return;
  }
  await webcam;
  if (etat.mode === "photo") await detecterPhoto();
}

demarrer();
