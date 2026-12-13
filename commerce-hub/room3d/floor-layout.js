// All coordinates are in metres. Only the tile formats are catalog specifications.
export const WIDTH = 8, DEPTH = 4.82;
export const PLANK = {length: 1.72, width: .195};
export const HERRINGBONE = {length: .75, width: .15};

export function tileSide(id) {
  return id === 13 ? .30 : .60;
}

// Centre the grid to avoid a thin strip of cut tiles at one wall.
export function tiles(id, visit) {
  const size = tileSide(id);
  const columns = Math.ceil(WIDTH / size), rows = Math.ceil(DEPTH / size);
  const startX = (WIDTH - columns * size) / 2, startY = (DEPTH - rows * size) / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) visit(startX + c * size, startY + r * size, size);
  }
}

export function boards(visit) {
  const {length, width} = PLANK;
  for (let r = 0; r * width < DEPTH; r++) {
    // Offset end joints without repeating the old three-row stagger.
    const offset = length * (.16 + .68 * ((r * .38196601125) % 1));
    for (let x = -offset; x < WIDTH; x += length) visit(x, r * width, length, width, false);
  }
}

// Coordinates relative to the centre, before rotating the whole field by 45°.
// Each new row steps LEFT one plank width. Upright planks from earlier rows
// fill the other half of the 2L period. The two orientations never overlap.
export function herringbone(visit) {
  const {length: L, width: w} = HERRINGBONE;
  const edge = (WIDTH + DEPTH) / (2 * Math.SQRT2);
  function piece(x, y, a, b, vertical) {
    // Cull each rectangle against the two axes of the rotated room.
    const radius = (a + b) / 2;
    if (Math.abs(x + y + radius) > WIDTH / Math.SQRT2 + radius ||
        Math.abs(y - x + (b - a) / 2) > DEPTH / Math.SQRT2 + radius) return;
    visit(x, y, a, b, vertical);
  }
  for (let row = Math.floor((-edge - L) / w); row * w < edge; row++) {
    const y = row * w;
    const start = Math.floor((y - edge) / (2 * L)) * 2 * L - y;
    for (let x = start; x < edge; x += 2 * L) {
      piece(x, y, L, w, false);
      piece(x + L, y, w, L, true);
    }
  }
}
