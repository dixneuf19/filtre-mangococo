// Per-fruit settings. Edit, save, reload the page.
//
// For each piece (leftEye, rightEye, mouth), "left" and "right" are as seen
// on screen, not from the character's point of view.
//   x, y      piece center, as a fraction of the fruit image (0 to 1)
//   width     piece width, as a fraction of the image width
//   rotation  extra rotation, in degrees (positive = clockwise)
//   padding   grows the cut around the eye or the lips
//             [horizontal, vertical], 1 = exact outline
// Placements made by hand in the page ("Placer yeux et bouche") override
// these values in that browser only.

export const FRUITS = [
  {
    id: "mango",
    switchLabel: "à la mangue",
    emoji: "🥭",
    image: "assets/mango.webp",
    background: "#2bb5a8",
    leftEye: { x: 0.33, y: 0.45, width: 0.25, rotation: 0, padding: [1.3, 3.2] },
    rightEye: { x: 0.67, y: 0.45, width: 0.25, rotation: 0, padding: [1.3, 3.2] },
    mouth: { x: 0.49, y: 0.71, width: 0.38, rotation: 0, padding: [1.15, 1.6] },
  },
  {
    id: "coconut",
    switchLabel: "à la coco",
    emoji: "🥥",
    image: "assets/coconut.webp",
    background: "#ff8a3d",
    leftEye: { x: 0.33, y: 0.42, width: 0.25, rotation: 0, padding: [1.3, 3.2] },
    rightEye: { x: 0.67, y: 0.42, width: 0.25, rotation: 0, padding: [1.3, 3.2] },
    mouth: { x: 0.50, y: 0.70, width: 0.38, rotation: 0, padding: [1.15, 1.6] },
  },
  {
    // Both fruits: the "2" pieces repeat the face on the second one
    id: "duo",
    switchLabel: "au duo",
    emoji: "🥭🥥",
    image: "assets/duo.webp",
    background: "#ff6fae",
    leftEye: { x: 0.22, y: 0.63, width: 0.15, rotation: -8, padding: [1.3, 3.2] },
    rightEye: { x: 0.43, y: 0.61, width: 0.15, rotation: -8, padding: [1.3, 3.2] },
    mouth: { x: 0.34, y: 0.81, width: 0.23, rotation: -8, padding: [1.15, 1.6] },
    leftEye2: { x: 0.54, y: 0.22, width: 0.16, rotation: 9, padding: [1.3, 3.2] },
    rightEye2: { x: 0.77, y: 0.25, width: 0.16, rotation: 9, padding: [1.3, 3.2] },
    mouth2: { x: 0.66, y: 0.40, width: 0.24, rotation: 9, padding: [1.15, 1.6] },
  },
];

export const STYLE = {
  // White scissor-cut border, in output image pixels
  border: 7,
  borderColor: "#fffaf0",
  // How jagged the scissor cut is (0 = clean cut)
  scissors: 0.1,
  // Shadow under the pieces, like glued paper
  shadow: true,
  // Pieces follow the head tilt
  followHead: true,
  // Motion smoothing (0 = raw, 0.9 = very soft)
  smoothing: 0.45,
  // Output image width, in pixels
  maxWidth: 1080,
  // Maximum video length, in seconds
  maxVideoSeconds: 60,
  // Bitrates, in bits per second: about 10 MB per minute of video
  videoBitrate: 1_200_000,
  audioBitrate: 128_000,
  // Video size where the browser has no video encoder (Firefox on Android), in
  // pixels, multiples of 16
  softwareVideoSize: [720, 896],
};
