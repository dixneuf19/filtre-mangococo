// Réglages des fruits. Éditer, sauvegarder, recharger la page.
//
// Pour chaque morceau (oeilGauche, oeilDroit, bouche), "gauche" et "droite"
// sont vus depuis l'écran, pas depuis le personnage.
//   x, y      centre du morceau, en fraction de l'image du fruit (0 à 1)
//   largeur   largeur du morceau, en fraction de la largeur de l'image
//   rotation  rotation ajoutée, en degrés (positif = sens horaire)
//   marge     agrandit la découpe autour de l'oeil ou des lèvres
//             [horizontal, vertical], 1 = contour exact

export const FRUITS = [
  {
    id: "mangue",
    nom: "Mangue",
    emoji: "🥭",
    image: "assets/mangue.svg",
    fond: "#2bb5a8",
    oeilGauche: { x: 0.37, y: 0.40, largeur: 0.25, rotation: 0, marge: [1.3, 3.2] },
    oeilDroit: { x: 0.66, y: 0.41, largeur: 0.25, rotation: 0, marge: [1.3, 3.2] },
    bouche: { x: 0.52, y: 0.66, largeur: 0.36, rotation: 0, marge: [1.15, 1.6] },
  },
  {
    id: "coco",
    nom: "Coco",
    emoji: "🥥",
    image: "assets/coco.svg",
    fond: "#ff8a3d",
    oeilGauche: { x: 0.36, y: 0.44, largeur: 0.24, rotation: 0, marge: [1.3, 3.2] },
    oeilDroit: { x: 0.64, y: 0.44, largeur: 0.24, rotation: 0, marge: [1.3, 3.2] },
    bouche: { x: 0.50, y: 0.70, largeur: 0.36, rotation: 0, marge: [1.15, 1.6] },
  },
];

export const STYLE = {
  // Bord blanc de découpe aux ciseaux, en pixels de l'image finale
  bord: 7,
  couleurBord: "#fffaf0",
  // Irrégularité du coup de ciseaux (0 = découpe propre)
  ciseaux: 0.1,
  // Ombre sous les morceaux, comme du papier collé
  ombre: true,
  // Les morceaux suivent l'inclinaison de la tête
  suivreTete: true,
  // Lissage des mouvements (0 = brut, 0.9 = très mou)
  lissage: 0.45,
  // Largeur maximale de l'image produite, en pixels
  largeurMax: 1080,
  // Durée maximale d'une vidéo, en secondes
  dureeMaxVideo: 60,
  // Débit vidéo, en bits par seconde
  debitVideo: 6_000_000,
};
