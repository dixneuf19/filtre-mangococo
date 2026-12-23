import { FaceLandmarker, FilesetResolver } from "./vendor/mediapipe/vision_bundle.mjs";
import { FRUITS, STYLE } from "./config.js";
import { loadMp4Library, toMp4 } from "./mp4.js";

// MediaPipe Face Landmarker mesh indices (478 points).
// "Right" and "left" are the filmed person's own.
const RIGHT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const LEFT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

// Resting size of a piece, relative to the distance between the eyes
const REST_SIZE = { eye: 0.48, mouth: 0.8 };
const OUTPUT_RATIO = 5 / 4; // Insta-style portrait, 1080 x 1350

// The pieces, with the height of their placement outline (relative to its width).
// The "2" pieces repeat the face on a second fruit, for backgrounds that define them.
const PIECES = [
  { key: "mouth", feature: "mouth", restSize: REST_SIZE.mouth, outlineHeight: 0.45, seed: 3 },
  { key: "leftEye", feature: "leftEye", restSize: REST_SIZE.eye, outlineHeight: 0.5, seed: 1 },
  { key: "rightEye", feature: "rightEye", restSize: REST_SIZE.eye, outlineHeight: 0.5, seed: 2 },
  { key: "mouth2", feature: "mouth", restSize: REST_SIZE.mouth, outlineHeight: 0.45, seed: 6 },
  { key: "leftEye2", feature: "leftEye", restSize: REST_SIZE.eye, outlineHeight: 0.5, seed: 4 },
  { key: "rightEye2", feature: "rightEye", restSize: REST_SIZE.eye, outlineHeight: 0.5, seed: 5 },
];
const PLACEMENTS_KEY = "mangococo-placements";
const BACKGROUND_KEY = "mangococo-background";

const $ = (id) => document.getElementById(id);
const canvas = $("output");
const ctx = canvas.getContext("2d");
const video = $("video");
const message = $("message");
const btnFruit = $("btn-fruit");
const btnWebcam = $("btn-webcam");
const btnSave = $("btn-save");
const faceFile = $("face-file");
const btnVideo = $("btn-video");
const rec = $("rec");
const recTime = $("rec-time");
const videoLabel = $("video-label");
const capture = $("capture");
const setup = $("setup");
const btnPlace = $("btn-place");
const btnDone = $("btn-done");
const backgroundFile = $("background-file");
const placementPanel = $("placement");
const btnReset = $("btn-reset");
const btnCopy = $("btn-copy");
const btnRemoveBackground = $("btn-remove-background");
const showMarkers = new URLSearchParams(location.search).has("markers");

const state = {
  detector: null,
  mode: "webcam", // or "photo"
  source: null, // HTMLVideoElement or HTMLImageElement
  stream: null,
  points: null, // smoothed landmarks, in source pixels
  lastVideoTime: -1,
  backgroundIndex: 0,
  backgrounds: [...FRUITS], // the fruits, plus the custom background if there is one
  images: new Map(),
  placements: readStorage(PLACEMENTS_KEY) ?? {}, // hand-made placements, per background
  placing: false,
  selected: null, // key of the selected piece in placement mode
  drag: null,
  exporting: false, // a video is being converted
  rect: null, // where the background is drawn, in canvas pixels
};

canvas.width = STYLE.maxWidth;
canvas.height = Math.round(STYLE.maxWidth * OUTPUT_RATIO);

function say(text) {
  message.textContent = text;
}

// Stable per-point noise, so the scissor cuts don't flicker
function noise(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image not found: ${src}`));
    img.src = src;
  });
}

async function createDetector() {
  const fileset = await FilesetResolver.forVisionTasks("vendor/mediapipe/wasm");
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: "vendor/mediapipe/models/face_landmarker.task", delegate },
    runningMode: "VIDEO",
    numFaces: 1,
  });
  try {
    return await FaceLandmarker.createFromOptions(fileset, options("GPU"));
  } catch (e) {
    console.warn("GPU unavailable, falling back to CPU", e);
    return await FaceLandmarker.createFromOptions(fileset, options("CPU"));
  }
}

function sourceSize(source) {
  return source instanceof HTMLVideoElement
    ? [source.videoWidth, source.videoHeight]
    : [source.naturalWidth, source.naturalHeight];
}

function keepPoints(landmarks, smooth) {
  if (!landmarks) {
    state.points = null;
    return;
  }
  const [w, h] = sourceSize(state.source);
  const a = smooth && state.points ? STYLE.smoothing : 0;
  state.points = landmarks.map((p, i) => {
    const x = p.x * w;
    const y = p.y * h;
    if (!a) return { x, y };
    const previous = state.points[i];
    return { x: previous.x * a + x * (1 - a), y: previous.y * a + y * (1 - a) };
  });
}

// ---------- Sources: webcam and photo ----------

async function startWebcam() {
  if (!navigator.mediaDevices?.getUserMedia) {
    say("Webcam indisponible ici (il faut du HTTPS). Importe une photo.");
    return;
  }
  say("Autorise la webcam…");
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (e) {
    console.warn(e);
    say("Webcam refusée ou absente. Importe une photo à la place.");
    return;
  }
  video.srcObject = state.stream;
  await video.play();
  if (state.detector) await state.detector.setOptions({ runningMode: "VIDEO" });
  state.mode = "webcam";
  state.source = video;
  state.points = null;
  state.lastVideoTime = -1;
  video.classList.remove("hidden");
  btnWebcam.hidden = true;
  say("");
}

function stopWebcam() {
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
  video.srcObject = null;
  video.classList.add("hidden");
}

async function useFacePhoto(file) {
  const url = URL.createObjectURL(file);
  let img;
  try {
    img = await loadImage(url);
  } catch {
    say("Impossible de lire cette image.");
    return;
  } finally {
    URL.revokeObjectURL(url);
  }
  stopWebcam();
  state.mode = "photo";
  state.source = img;
  btnWebcam.hidden = false;
  await detectPhoto();
}

async function detectPhoto() {
  if (!state.detector || state.mode !== "photo") return;
  await state.detector.setOptions({ runningMode: "IMAGE" });
  const result = state.detector.detect(state.source);
  keepPoints(result.faceLandmarks[0], false);
  say(state.points ? "" : "Pas de visage trouvé sur cette photo.");
}

// ---------- Drawing ----------

function center(indices) {
  let x = 0;
  let y = 0;
  for (const i of indices) {
    x += state.points[i].x;
    y += state.points[i].y;
  }
  return { x: x / indices.length, y: y / indices.length };
}

// A fruit fits in the frame with a margin, a custom photo fills the whole frame
function backgroundRect(img, cover) {
  const margin = cover ? 0 : 0.04;
  const W = canvas.width * (1 - 2 * margin);
  const H = canvas.height * (1 - 2 * margin);
  const scale = (cover ? Math.max : Math.min)(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  return { x: (canvas.width - w) / 2, y: (canvas.height - h) / 2, w, h };
}

// Pastes one face piece (eye or mouth) onto the background.
function pastePiece({ indices, placement, rect, tilt, eyeDistance, mirror, restSize, seed }) {
  const c = center(indices);
  const cos = Math.cos(-tilt);
  const sin = Math.sin(-tilt);
  const [px, py] = placement.padding ?? [1, 1];

  // Outline in a local frame, head straightened, centered on the piece
  const outline = indices.map((i, k) => {
    const dx = state.points[i].x - c.x;
    const dy = state.points[i].y - c.y;
    const jag = 1 + STYLE.scissors * noise(seed * 100 + k);
    return {
      x: (dx * cos - dy * sin) * px * jag,
      y: (dx * sin + dy * cos) * py * jag,
    };
  });

  const s = (placement.width * rect.w) / (restSize * eyeDistance);
  const screenTilt = mirror ? -tilt : tilt;
  const rotation = (placement.rotation * Math.PI) / 180 + (STYLE.followHead ? screenTilt : 0);

  const path = new Path2D();
  outline.forEach((p, k) => (k ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();

  ctx.save();
  ctx.translate(rect.x + placement.x * rect.w, rect.y + placement.y * rect.h);
  ctx.rotate(rotation);
  ctx.scale(mirror ? -s : s, s);

  // White cut border, with a glued-paper shadow
  ctx.save();
  if (STYLE.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 7;
  }
  ctx.fillStyle = STYLE.borderColor;
  ctx.strokeStyle = STYLE.borderColor;
  ctx.lineJoin = "miter";
  ctx.lineWidth = (2 * STYLE.border) / s;
  ctx.stroke(path);
  ctx.fill(path);
  ctx.restore();

  // The real pixels, cut out
  ctx.clip(path);
  ctx.rotate(-tilt);
  ctx.translate(-c.x, -c.y);
  ctx.drawImage(state.source, 0, 0);
  ctx.restore();
}

function drawMarker(x, y) {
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

function currentBackground() {
  return state.backgrounds[state.backgroundIndex];
}

function piecesOf(background) {
  return PIECES.filter((piece) => background[piece.key]);
}

// A piece's placement: the hand-made one if any, otherwise the one from config.js
function placementOf(background, key) {
  return { ...background[key], ...state.placements[background.id]?.[key] };
}

function draw() {
  const background = currentBackground();
  const img = state.images.get(background.id);
  ctx.fillStyle = background.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!img) return;
  const rect = backgroundRect(img, background.custom);
  state.rect = rect;
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);

  if (state.points && state.source) {
    const mirror = state.mode === "webcam";
    const right = center(RIGHT_EYE);
    const left = center(LEFT_EYE);
    const tilt = Math.atan2(left.y - right.y, left.x - right.x);
    const eyeDistance = Math.hypot(left.x - right.x, left.y - right.y);
    const common = { rect, tilt, eyeDistance, mirror };
    // Mirrored, the person's left eye shows on the left of the screen
    const [screenLeftEye, screenRightEye] = mirror ? [LEFT_EYE, RIGHT_EYE] : [RIGHT_EYE, LEFT_EYE];
    const indices = { mouth: LIPS, leftEye: screenLeftEye, rightEye: screenRightEye };
    for (const piece of piecesOf(background)) {
      pastePiece({
        ...common,
        indices: indices[piece.feature],
        placement: placementOf(background, piece.key),
        restSize: piece.restSize,
        seed: piece.seed,
      });
    }
  }

  if (state.placing) drawOutlines(background, rect);
  if (showMarkers) {
    for (const piece of piecesOf(background)) {
      const p = placementOf(background, piece.key);
      drawMarker(rect.x + p.x * rect.w, rect.y + p.y * rect.h);
    }
  }
}

function loop() {
  // Leave the phone's power to the video conversion
  if (state.exporting) {
    requestAnimationFrame(loop);
    return;
  }
  if (state.detector && state.mode === "webcam" && video.readyState >= 2 && video.currentTime !== state.lastVideoTime) {
    state.lastVideoTime = video.currentTime;
    const result = state.detector.detectForVideo(video, performance.now());
    keepPoints(result.faceLandmarks[0], true);
    if (!message.textContent || message.dataset.noFace) {
      message.dataset.noFace = state.points ? "" : "1";
      say(state.points ? "" : "Montre ton visage à la caméra 👀");
    }
  }
  draw();
  copyToSmallCanvas();
  requestAnimationFrame(loop);
}

// ---------- Buttons ----------

function updateFruitButton() {
  const next = state.backgrounds[(state.backgroundIndex + 1) % state.backgrounds.length];
  btnFruit.querySelector(".icon").textContent = next.emoji;
  btnFruit.querySelector(".label").textContent = next.name;
  btnFruit.setAttribute("aria-label", `Passer à : ${next.name}`);
  btnRemoveBackground.hidden = !currentBackground().custom;
}

function selectBackground(index) {
  state.backgroundIndex = index;
  state.selected = null;
  updateFruitButton();
}

btnFruit.addEventListener("click", () => selectBackground((state.backgroundIndex + 1) % state.backgrounds.length));

btnWebcam.addEventListener("click", () => {
  startWebcam();
  showScene();
});

faceFile.addEventListener("change", () => {
  const file = faceFile.files?.[0];
  if (file) {
    useFacePhoto(file);
    showScene();
  }
  faceFile.value = "";
});

function fileName(extension) {
  const date = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `mango-coco-${currentBackground().id}-${date}.${extension}`;
}

// On a phone, opens the share sheet (save, Insta, WhatsApp…). Elsewhere, downloads the file.
async function shareOrDownload(blob, name) {
  const file = new File([blob], name, { type: blob.type });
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
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

btnSave.addEventListener("click", () => {
  // Keep the placement outlines out of the image
  if (state.placing) {
    togglePlacing(false);
    draw();
  }
  canvas.toBlob((blob) => blob && shareOrDownload(blob, fileName("png")), "image/png");
});

// ---------- Video with sound ----------

// MP4 first: it is what Instagram and phones play everywhere.
const VIDEO_FORMATS = [
  ["video/mp4;codecs=avc1,mp4a.40.2", "mp4"],
  ["video/mp4", "mp4"],
  ["video/webm;codecs=vp9,opus", "webm"],
  ["video/webm;codecs=vp8,opus", "webm"],
  ["video/webm", "webm"],
];

const recording = { recorder: null, chunks: [], start: 0, timer: null, smallCanvas: null };

async function startRecording() {
  if (!window.MediaRecorder || !canvas.captureStream) {
    say("Ce navigateur ne sait pas filmer. Essaie Chrome, Firefox ou Safari récent.");
    return;
  }
  const format = VIDEO_FORMATS.find(([type]) => MediaRecorder.isTypeSupported(type));
  if (!format) {
    say("Aucun format vidéo disponible dans ce navigateur.");
    return;
  }

  if (state.placing) togglePlacing(false);
  btnVideo.disabled = true;
  setup.disabled = true; // the stop button must stay on screen
  loadMp4Library().catch((e) => console.warn("MP4 library not loaded", e));
  let microphone = null;
  try {
    // Settings for music: no noise filters eating the brass
    microphone = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
  } catch (e) {
    console.warn(e);
    say("Micro refusé : la vidéo sera muette.");
  }

  const [type, extension] = format;
  // Without a built-in encoder, film smaller: less work now and for the conversion
  if (extension !== "mp4" && !("VideoEncoder" in window)) {
    recording.smallCanvas = document.createElement("canvas");
    [recording.smallCanvas.width, recording.smallCanvas.height] = STYLE.softwareVideoSize;
    copyToSmallCanvas();
  }
  const stream = (recording.smallCanvas ?? canvas).captureStream(30);
  microphone?.getAudioTracks().forEach((track) => stream.addTrack(track));

  const recorder = new MediaRecorder(stream, {
    mimeType: type,
    // WebM is re-encoded afterwards: record it in better quality to limit the loss
    videoBitsPerSecond: extension === "mp4" ? STYLE.videoBitrate : 4 * STYLE.videoBitrate,
    audioBitsPerSecond: STYLE.audioBitrate,
  });
  recording.recorder = recorder;
  recording.chunks = [];
  recorder.ondataavailable = (e) => e.data.size && recording.chunks.push(e.data);
  recorder.onstop = () => {
    stream.getTracks().forEach((track) => track.stop());
    const blob = new Blob(recording.chunks, { type: type.split(";")[0] });
    recording.chunks = [];
    if (blob.size) exportVideo(blob, extension);
    else setup.disabled = false;
  };
  recorder.start(1000);

  recording.start = performance.now();
  recording.timer = setInterval(updateClock, 250);
  updateClock();
  rec.hidden = false;
  videoLabel.textContent = "Arrêter";
  btnVideo.classList.add("recording");
  btnVideo.disabled = false;
}

function copyToSmallCanvas() {
  const small = recording.smallCanvas;
  small?.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
}

async function exportVideo(blob, extension) {
  const name = fileName("mp4");
  state.exporting = true;
  btnVideo.disabled = true;
  videoLabel.textContent = "Préparation…";
  try {
    const mp4 = await toMp4(blob, (progress) => {
      videoLabel.textContent = `Préparation ${Math.round(progress * 100)} %`;
    });
    await shareOrDownload(mp4, name);
  } catch (e) {
    console.warn("MP4 conversion failed, keeping the original recording", e);
    if (extension !== "mp4") say("Conversion en MP4 impossible ici : la vidéo est en WebM.");
    await shareOrDownload(blob, name.replace(/mp4$/, extension));
  } finally {
    state.exporting = false;
    setup.disabled = false;
    videoLabel.textContent = "Filmer";
    btnVideo.disabled = false;
  }
}

function stopRecording() {
  clearInterval(recording.timer);
  if (recording.recorder?.state === "recording") recording.recorder.stop();
  recording.recorder = null;
  recording.smallCanvas = null;
  rec.hidden = true;
  videoLabel.textContent = "Filmer";
  btnVideo.classList.remove("recording");
}

function updateClock() {
  const seconds = Math.floor((performance.now() - recording.start) / 1000);
  recTime.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  if (seconds >= STYLE.maxVideoSeconds) stopRecording();
}

btnVideo.addEventListener("click", () => (recording.recorder ? stopRecording() : startRecording()));

// ---------- Custom background and hand placement ----------

// Everything stays in the browser (localStorage), nothing is sent anywhere.
function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.warn("Could not save to localStorage", e);
    return false;
  }
}

async function addCustomBackground(dataUrl) {
  const img = await loadImage(dataUrl);
  // Starting positions: the coconut's, to be adjusted by hand
  const template = FRUITS.find((f) => f.id === "coconut") ?? FRUITS[0];
  const background = { ...template, id: "custom", name: "Mon fond", emoji: "🍍", image: dataUrl, background: "#000", custom: true };
  state.images.set("custom", img);
  state.backgrounds = [...FRUITS, background];
  return state.backgrounds.length - 1;
}

// Shrinks the photo so it fits in localStorage (a few MB at most)
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

backgroundFile.addEventListener("change", async () => {
  const file = backgroundFile.files?.[0];
  backgroundFile.value = "";
  if (!file) return;
  let dataUrl;
  try {
    dataUrl = await shrinkPhoto(file);
  } catch {
    say("Impossible de lire cette image.");
    return;
  }
  const index = await addCustomBackground(dataUrl);
  const saved = writeStorage(BACKGROUND_KEY, { image: dataUrl });
  selectBackground(index);
  togglePlacing(true);
  say(saved ? "Place les yeux et la bouche sur ton fond ✋" : "Fond chargé, mais trop gros pour être gardé après rechargement.");
});

btnRemoveBackground.addEventListener("click", () => {
  localStorage.removeItem(BACKGROUND_KEY);
  delete state.placements.custom;
  writeStorage(PLACEMENTS_KEY, state.placements);
  state.images.delete("custom");
  state.backgrounds = [...FRUITS];
  selectBackground(0);
});

function togglePlacing(on) {
  state.placing = on;
  state.selected = null;
  placementPanel.hidden = !on;
  capture.hidden = on;
  setup.hidden = on;
  canvas.classList.toggle("placing", on);
  if (on) showScene();
}

// Back to the picture after using the buttons further down
function showScene() {
  window.scrollTo(0, 0);
}

btnPlace.addEventListener("click", () => togglePlacing(true));
btnDone.addEventListener("click", () => togglePlacing(false));

btnReset.addEventListener("click", () => {
  delete state.placements[currentBackground().id];
  writeStorage(PLACEMENTS_KEY, state.placements);
});

btnCopy.addEventListener("click", async () => {
  const background = currentBackground();
  const round = (v) => Math.round(v * 1000) / 1000;
  const lines = piecesOf(background).map(({ key }) => {
    const p = placementOf(background, key);
    return `    ${key}: { x: ${round(p.x)}, y: ${round(p.y)}, width: ${round(p.width)}, rotation: ${Math.round(p.rotation)}, padding: [${p.padding.join(", ")}] },`;
  }).join("\n");
  try {
    await navigator.clipboard.writeText(lines);
    say("Réglages copiés : colle-les dans config.js 📋");
  } catch {
    console.log(lines);
    say("Copie impossible ici : les réglages sont dans la console.");
  }
});

// A piece's geometry on the canvas: center, half width, angle, handle
function geometry(background, key, rect) {
  const p = placementOf(background, key);
  const angle = (p.rotation * Math.PI) / 180;
  // The outline follows the visible cut, padding included
  const half = ((p.padding?.[0] ?? 1) * p.width * rect.w) / 2;
  const cx = rect.x + p.x * rect.w;
  const cy = rect.y + p.y * rect.h;
  return { cx, cy, half, angle, hx: cx + Math.cos(angle) * half, hy: cy + Math.sin(angle) * half };
}

// Canvas pixels per CSS pixel, so outlines and handles keep the same on-screen size
function canvasPixel() {
  return canvas.width / canvas.getBoundingClientRect().width || 1;
}

function drawOutlines(background, rect) {
  const px = canvasPixel();
  for (const piece of piecesOf(background)) {
    const g = geometry(background, piece.key, rect);
    const isSelected = state.selected === piece.key;
    ctx.save();
    ctx.translate(g.cx, g.cy);
    ctx.rotate(g.angle);
    ctx.strokeStyle = isSelected ? "#ff1f9a" : "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3 * px;
    ctx.setLineDash(isSelected ? [] : [10 * px, 8 * px]);
    ctx.beginPath();
    ctx.ellipse(0, 0, g.half, g.half * piece.outlineHeight, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (isSelected) {
      ctx.save();
      ctx.fillStyle = "#ff1f9a";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3 * px;
      ctx.beginPath();
      ctx.arc(g.hx, g.hy, 14 * px, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

function canvasPoint(e) {
  const b = canvas.getBoundingClientRect();
  return { x: ((e.clientX - b.left) / b.width) * canvas.width, y: ((e.clientY - b.top) / b.height) * canvas.height };
}

function updatePlacement(key, changes) {
  const id = currentBackground().id;
  state.placements[id] ??= {};
  state.placements[id][key] = { ...state.placements[id][key], ...changes };
}

canvas.addEventListener("pointerdown", (e) => {
  if (!state.placing || !state.rect) return;
  const p = canvasPoint(e);
  const background = currentBackground();
  const px = canvasPixel();

  if (state.selected) {
    const g = geometry(background, state.selected, state.rect);
    if (Math.hypot(p.x - g.hx, p.y - g.hy) < 28 * px) {
      state.drag = { type: "handle", key: state.selected };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
  }
  // Topmost piece first (the eyes are drawn after the mouth)
  const hit = piecesOf(background).reverse().find((piece) => {
    const g = geometry(background, piece.key, state.rect);
    const cos = Math.cos(-g.angle);
    const sin = Math.sin(-g.angle);
    const dx = p.x - g.cx;
    const dy = p.y - g.cy;
    const u = (dx * cos - dy * sin) / g.half;
    const v = (dx * sin + dy * cos) / Math.max(g.half * piece.outlineHeight, 20 * px);
    return u * u + v * v <= 1.2;
  });
  state.selected = hit?.key ?? null;
  if (hit) {
    const g = geometry(background, hit.key, state.rect);
    state.drag = { type: "move", key: hit.key, dx: p.x - g.cx, dy: p.y - g.cy };
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener("pointermove", (e) => {
  const drag = state.drag;
  if (!drag || !state.rect) return;
  const p = canvasPoint(e);
  const rect = state.rect;
  if (drag.type === "move") {
    updatePlacement(drag.key, {
      x: (p.x - drag.dx - rect.x) / rect.w,
      y: (p.y - drag.dy - rect.y) / rect.h,
    });
  } else {
    const placement = placementOf(currentBackground(), drag.key);
    const g = geometry(currentBackground(), drag.key, rect);
    const vx = p.x - g.cx;
    const vy = p.y - g.cy;
    updatePlacement(drag.key, {
      width: Math.min(1.5, Math.max(0.04, (2 * Math.hypot(vx, vy)) / ((placement.padding?.[0] ?? 1) * rect.w))),
      rotation: (Math.atan2(vy, vx) * 180) / Math.PI,
    });
  }
});

function endDrag() {
  if (!state.drag) return;
  state.drag = null;
  writeStorage(PLACEMENTS_KEY, state.placements);
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

// Mouse wheel: grow or shrink the selected piece
canvas.addEventListener(
  "wheel",
  (e) => {
    if (!state.placing || !state.selected) return;
    e.preventDefault();
    const p = placementOf(currentBackground(), state.selected);
    updatePlacement(state.selected, { width: Math.min(1.5, Math.max(0.04, p.width * Math.exp(-e.deltaY * 0.001))) });
    writeStorage(PLACEMENTS_KEY, state.placements);
  },
  { passive: false },
);

// ---------- Startup ----------

async function start() {
  await Promise.all(FRUITS.map(async (f) => state.images.set(f.id, await loadImage(f.image))));
  const savedBackground = readStorage(BACKGROUND_KEY);
  if (savedBackground) {
    try {
      await addCustomBackground(savedBackground.image);
    } catch {
      localStorage.removeItem(BACKGROUND_KEY);
    }
  }
  updateFruitButton();
  requestAnimationFrame(loop);
  const webcam = startWebcam();
  try {
    state.detector = await createDetector();
  } catch (e) {
    console.error(e);
    say("Le détecteur de visage n'a pas pu se charger.");
    return;
  }
  await webcam;
  if (state.mode === "photo") await detectPhoto();
}

start();
