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
    name: "mangue",
    emoji: "🥭",
    image: "assets/mango.svg",
    background: "#2bb5a8",
    leftEye: { x: 0.37, y: 0.40, width: 0.25, rotation: 0, padding: [1.3, 3.2] },
    rightEye: { x: 0.66, y: 0.41, width: 0.25, rotation: 0, padding: [1.3, 3.2] },
    mouth: { x: 0.52, y: 0.66, width: 0.36, rotation: 0, padding: [1.15, 1.6] },
  },
  {
    id: "coconut",
    name: "coco",
    emoji: "🥥",
    image: "assets/coconut.svg",
    background: "#ff8a3d",
    leftEye: { x: 0.36, y: 0.44, width: 0.24, rotation: 0, padding: [1.3, 3.2] },
    rightEye: { x: 0.64, y: 0.44, width: 0.24, rotation: 0, padding: [1.3, 3.2] },
    mouth: { x: 0.50, y: 0.70, width: 0.36, rotation: 0, padding: [1.15, 1.6] },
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
  // Video bitrate, in bits per second
  videoBitrate: 6_000_000,
};
