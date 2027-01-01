// What he flies in, as numbers: a suit is where its cloth is sewn to him and how it carries, a canopy is its cells and lines. Nothing that draws or moves them knows a name or a colour.
// Colours: '#rrggbb', or the name of a dye he wears already ('jacket', 'trousers', 'gloves'), so the wings belong to whatever clothes he has on.
export const SUITS = {
  own: {
    arm: { // from the sleeve to the side of his body
      down: 0.3, // how far the wing reaches down the leg, part of the shin from the knee to the ankle
      hollow: 0.09, // how far its rear edge is cut in
      thick: 0.075, // m, filled with air, at the sleeve
      belly: 0.085, // m the air pushes it up at his own weight
      ribs: 7, // sewn walls between sleeve and body
    },
    tail: { down: 1.12, hollow: 0.07, thick: 0.07, belly: 0.05, ribs: 5 },
    colours: { main: 'jacket', under: '#26292e', band: '#e9e4d6', edge: '#1d1f23', tail: '#23262b', pack: '#24272c' },
    thin: 0.32, // how much sun shines through one layer
    band: 0.075, // m, the light strip before the rear edge
  },
};
export const CANOPIES = {
  own: {
    span: 8.4, chord: 2.9, cells: 9, thick: 0.17, // m; part of the chord
    lines: 6.3, // m from his shoulders to the cloth
    colours: { main: '#c8501c', band: '#ece7da', edge: '#23262b', under: '#d8622a' },
    dark: [0, 8], pale: [4], // which cells have which colour, from his left
    thin: 0.55,
  },
};
