// Whole-cube rotations for rubiks-cube-solver-01.
//
// A two-phase search is tied to one axis: its phase 1 only ever turns U and D by
// quarters and the other faces by halves. The same cube is easy or hard for the
// search depending on which physical axis plays U/D, so this module relabels the
// cube's faces by a rotation and hands the search a different axis. Three axes
// exist (U/D, R/L, F/B); a rotation about the U/D axis itself only reorders the
// search, so one representative per axis is enough.
//
// A rotation is a signed permutation matrix with determinant +1, acting on the
// 3D coordinates of the 54 facelets. Relabelling (not just moving the letters)
// is what keeps the result a valid cube: the sticker that sat on the old R face
// sits on the new U face, and its colour — the R-face colour — is now called U,
// so the string's centres still name their own faces and the solved cube stays
// the solved string. A move on the rotated cube maps back through the inverse
// face map with its power unchanged: a rotation preserves turn direction.
//
// Pure: nothing read, nothing random, nothing clocked. Deterministic.

export const FACES = 'URFDLB';

// The outward normal of each face, in U, R, F, D, L, B order.
const NORMALS = [
  [0, 1, 0], // U
  [1, 0, 0], // R
  [0, 0, 1], // F
  [0, -1, 0], // D
  [-1, 0, 0], // L
  [0, 0, -1], // B
];

// The 3D position of facelet (face f, slot i), r = i / 3, c = i % 3, read row by
// row as the face is seen from outside with U up for the side faces, F at the
// bottom of U's picture and F at the top of D's. (Matches cube.mjs's facelets:
// the URF corner's three facelets U9, R1, F3 all sit at (1, 1, 1).)
function positionOf(face, slot) {
  const row = (slot / 3) | 0;
  const col = slot % 3;
  switch (face) {
    case 0: return [col - 1, 1, row - 1]; // U: rows run B -> F
    case 1: return [1, 1 - row, 1 - col]; // R: columns run F -> B
    case 2: return [col - 1, 1 - row, 1]; // F: columns run L -> R
    case 3: return [col - 1, -1, 1 - row]; // D: rows run F -> B
    case 4: return [-1, 1 - row, col - 1]; // L: columns run B -> F
    default: return [1 - col, 1 - row, -1]; // B: columns run R -> L
  }
}

// The slot a facelet at `position` with outward `normal` occupies.
function slotOf(position, normal) {
  const face = NORMALS.findIndex(
    (n) => n[0] === normal[0] && n[1] === normal[1] && n[2] === normal[2],
  );
  const [x, y, z] = position;
  let row;
  let col;
  switch (face) {
    case 0: row = z + 1; col = x + 1; break;
    case 1: row = 1 - y; col = 1 - z; break;
    case 2: row = 1 - y; col = x + 1; break;
    case 3: row = 1 - z; col = x + 1; break;
    case 4: row = 1 - y; col = z + 1; break;
    default: row = 1 - y; col = 1 - x; break;
  }
  return 9 * face + 3 * row + col;
}

const applyMatrix = (m, v) => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];
const transpose = (m) => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
];
const determinant = (m) =>
  m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
  m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
  m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

// Every rotation matrix: the signed permutation matrices of determinant +1.
function rotationMatrices() {
  const found = [];
  const orders = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2],
    [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  for (const order of orders) {
    for (const s0 of [1, -1]) {
      for (const s1 of [1, -1]) {
        for (const s2 of [1, -1]) {
          const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
          m[0][order[0]] = s0;
          m[1][order[1]] = s1;
          m[2][order[2]] = s2;
          if (determinant(m) === 1) found.push(m);
        }
      }
    }
  }
  return found;
}

// A rotation as data: where each facelet goes, which face each face becomes,
// and how to carry a facelet string and a move list across it.
function buildRotation(matrix) {
  const inverse = transpose(matrix); // a rotation's inverse is its transpose
  // perm[i]: the old slot of the sticker now sitting at new slot i.
  const perm = new Array(54);
  for (let face = 0; face < 6; face++) {
    for (let slot = 0; slot < 9; slot++) {
      const at = 9 * face + slot;
      perm[at] = slotOf(
        applyMatrix(inverse, positionOf(face, slot)),
        applyMatrix(inverse, NORMALS[face]),
      );
    }
  }
  // faceOf[old face] = new face: where the old face's outward normal points now.
  const faceOf = new Array(6);
  for (let face = 0; face < 6; face++) {
    const turned = applyMatrix(matrix, NORMALS[face]);
    faceOf[face] = NORMALS.findIndex(
      (n) => n[0] === turned[0] && n[1] === turned[1] && n[2] === turned[2],
    );
  }
  // unfaceOf[new face] = old face, for carrying moves back.
  const unfaceOf = new Array(6);
  for (let face = 0; face < 6; face++) unfaceOf[faceOf[face]] = face;
  return {
    // Which old face lands on U: the rotation's axis, as a face index.
    upFace: faceOf.indexOf(0),
    // The relabelled facelet string of the cube `s` names.
    applyFacelets(s) {
      return perm
        .map((old) => FACES[faceOf[FACES.indexOf(s[old])]])
        .join('');
    },
    // One move on the rotated cube, carried back to the cube it came from.
    unmapMove(move) {
      return unfaceOf[(move / 3) | 0] * 3 + (move % 3);
    },
    unmapMoves(moves) {
      return moves.map((move) => unfaceOf[(move / 3) | 0] * 3 + (move % 3));
    },
  };
}

// One rotation per two-phase axis: the old U face, the old R face and the old F
// face each taking the U seat in turn. (U/D, R/L and F/B are the three axes;
// the D, L, B seats are the same axes seen from the other end.)
export function axisRotations() {
  const byUpFace = new Map();
  for (const matrix of rotationMatrices()) {
    const rotation = buildRotation(matrix);
    if (!byUpFace.has(rotation.upFace)) byUpFace.set(rotation.upFace, rotation);
  }
  return [byUpFace.get(0), byUpFace.get(1), byUpFace.get(2)];
}
