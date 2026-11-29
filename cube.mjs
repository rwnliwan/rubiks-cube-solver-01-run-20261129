// The 3x3x3 cube in cubie form for rubiks-cube-solver-01.
//
// Ported from cubejs 1.3.2's src/cube.coffee (MIT, "Copyright (c) 2013-2017
// Petri Lehtinen <petri@digip.org>", "Copyright (c) 2018 Ludovic Fernandez"):
// its cubie model and its six face turns only. Pure: it reads nothing but its
// arguments. The generator, the checker and this solver share the model.
//
// The facelet string (cube.txt) is Kociemba's: 54 letters, the faces in the
// order U, R, F, D, L, B, nine facelets each, read row by row as the face is
// seen from outside the cube with U up for R, F, L and B, F at the bottom of
// U's picture and F at the top of D's. Each letter names the face whose centre
// colour the facelet has, so the solved cube is
// UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB. The net, facelet
// numbers 1 to 9 a face:
//
//              U1 U2 U3
//              U4 U5 U6
//              U7 U8 U9
//    L1 L2 L3  F1 F2 F3  R1 R2 R3  B1 B2 B3
//    L4 L5 L6  F4 F5 F6  R4 R5 R6  B4 B5 B6
//    L7 L8 L9  F7 F8 F9  R7 R8 R9  B7 B8 B9
//              D1 D2 D3
//              D4 D5 D6
//              D7 D8 D9
//
// A move is a face letter (U, R, F, D, L or B) for a clockwise quarter turn of
// that face as seen looking at it, the letter and 2 for a half turn, or the
// letter and ' for a counter-clockwise quarter turn: the half-turn metric,
// each counting as one move. The centres never move.

export const FACES = 'URFDLB';

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB, DR,
// DF, DL, DB, FR, FL, BL, BR, in that order.
const [URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB] = [0, 1, 2, 3, 4, 5, 6, 7];
const [UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR] =
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

// Slot of facelet `n` (1-based) of face `face` in the 54-letter string.
const at = (face, n) => 9 * FACES.indexOf(face) + n - 1;

// The three facelets of each corner cubie, and the two of each edge cubie.
const CORNER_SLOTS = [
  [at('U', 9), at('R', 1), at('F', 3)], [at('U', 7), at('F', 1), at('L', 3)],
  [at('U', 1), at('L', 1), at('B', 3)], [at('U', 3), at('B', 1), at('R', 3)],
  [at('D', 3), at('F', 9), at('R', 7)], [at('D', 1), at('L', 9), at('F', 7)],
  [at('D', 7), at('B', 9), at('L', 7)], [at('D', 9), at('R', 9), at('B', 7)],
];
const EDGE_SLOTS = [
  [at('U', 6), at('R', 2)], [at('U', 8), at('F', 2)], [at('U', 4), at('L', 2)], [at('U', 2), at('B', 2)],
  [at('D', 6), at('R', 8)], [at('D', 2), at('F', 8)], [at('D', 4), at('L', 8)], [at('D', 8), at('B', 8)],
  [at('F', 6), at('R', 4)], [at('F', 4), at('L', 6)], [at('B', 6), at('L', 4)], [at('B', 4), at('R', 6)],
];

// The colour letters of each cubie, in the same order as the slots above.
const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six face turns as cubie permutations and orientation changes
// (cubejs's Cube.moves, in U R F D L B order). A turn is applied by
// cornerMultiply/edgeMultiply below; a quarter turn applies it once, a half
// turn twice, a counter-quarter three times.
export const FACE_TURNS = Object.freeze([
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
]);

// A cube in cubie form: cp, co (8 corners), ep, eo (12 edges). A move number
// is face * 3 + power, power 0 a quarter turn, 1 a half, 2 a counter-quarter.
export class Cube {
  constructor(other) {
    this.cp = other ? other.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = other ? other.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = other ? other.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = other ? other.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  clone() {
    return new Cube(this);
  }

  // This cube times `turn` (a face turn or any cube), corners only.
  cornerMultiply(turn) {
    const cp = new Array(8);
    const co = new Array(8);
    for (let to = 0; to < 8; to++) {
      const from = turn.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + turn.co[to]) % 3;
    }
    this.cp = cp;
    this.co = co;
    return this;
  }

  // This cube times `turn`, edges only.
  edgeMultiply(turn) {
    const ep = new Array(12);
    const eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = turn.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + turn.eo[to]) % 2;
    }
    this.ep = ep;
    this.eo = eo;
    return this;
  }

  // Applies move number `move`.
  turn(move) {
    const face = FACE_TURNS[(move / 3) | 0];
    for (let k = 0; k <= move % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }

  // Applies a list of move numbers, in order.
  apply(moves) {
    for (const move of moves) this.turn(move);
    return this;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  // The facelet string of this cube.
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) {
      for (let n = 0; n < 3; n++) {
        out[CORNER_SLOTS[i][(n + this.co[i]) % 3]] = CORNER_NAMES[this.cp[i]][n];
      }
    }
    for (let i = 0; i < 12; i++) {
      for (let n = 0; n < 2; n++) {
        out[EDGE_SLOTS[i][(n + this.eo[i]) % 2]] = EDGE_NAMES[this.ep[i]][n];
      }
    }
    return out.join('');
  }

  // The cube a facelet string names, or null when it names none a cube can be in.
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const cube = new Cube();
    const seenCorners = new Set();
    for (let i = 0; i < 8; i++) {
      let twist = 0;
      while (twist < 3 && s[CORNER_SLOTS[i][twist]] !== 'U' && s[CORNER_SLOTS[i][twist]] !== 'D') twist++;
      if (twist === 3) return null;
      const second = s[CORNER_SLOTS[i][(twist + 1) % 3]];
      const third = s[CORNER_SLOTS[i][(twist + 2) % 3]];
      const found = CORNER_NAMES.findIndex(
        (name) => name[0] === s[CORNER_SLOTS[i][twist]] && name[1] === second && name[2] === third,
      );
      if (found < 0 || seenCorners.has(found)) return null;
      seenCorners.add(found);
      cube.cp[i] = found;
      cube.co[i] = twist;
    }
    const seenEdges = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_SLOTS[i][0]];
      const b = s[EDGE_SLOTS[i][1]];
      let found = EDGE_NAMES.findIndex((name) => name[0] === a && name[1] === b);
      let flip = 0;
      if (found < 0) {
        found = EDGE_NAMES.findIndex((name) => name[0] === b && name[1] === a);
        flip = 1;
      }
      if (found < 0 || seenEdges.has(found)) return null;
      seenEdges.add(found);
      cube.ep[i] = found;
      cube.eo[i] = flip;
    }
    if (cube.toFacelets() !== s) return null;
    return cube;
  }
}

// The name of move number `move`: U, U2, U', R, ...
export const moveName = (move) => FACES[(move / 3) | 0] + ['', '2', "'"][move % 3];

// A move string (moves separated by white space) as move numbers, or null
// when a token is no move.
export function parseMoves(text) {
  const out = [];
  for (const token of text.split(/\s+/)) {
    if (token === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(token);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}
