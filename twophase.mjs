// Herbert Kociemba's two-phase solver for rubiks-cube-solver-01, as cubejs 1.3.2
// implements it (src/solve.coffee: its coordinates, move tables, pruning tables
// and move restrictions; MIT, "Copyright (c) 2013-2017 Petri Lehtinen
// <petri@digip.org>", "Copyright (c) 2018 Ludovic Fernandez"), ported to an ES
// module on typed arrays, with one change of driver: solve() keeps searching
// after its first solution for shorter ones, as Kociemba's own Cube Explorer
// does, until a node budget is spent. Deterministic: it counts nodes, never
// the clock.
//
//   initTables()                                     builds the tables once (about a second)
//   solve(cube, {maxLength, nodes, first})           {moves, nodes}: the shortest solution it found
//                                                    within maxLength moves and `nodes` search
//                                                    nodes; with `first`, the first one only

import { FACE_TURNS, Cube } from './cube.mjs';

// ---------------------------------------------------------------- small combinatorics

const binom = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const factorial = (n) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
// Rotate a[lo..hi] one step left / right, in place.
const rotateLeft = (a, lo, hi) => {
  const t = a[lo];
  for (let i = lo; i < hi; i++) a[i] = a[i + 1];
  a[hi] = t;
};
const rotateRight = (a, lo, hi) => {
  const t = a[hi];
  for (let i = hi; i > lo; i--) a[i] = a[i - 1];
  a[lo] = t;
};

// ---------------------------------------------------------------- coordinates

// cubejs's permutationIndex: {get(cube), set(cube, index)} for the cubies
// start..end of the corners or the edges.
function permutationIndex(corners, start, end, fromEnd = false) {
  const span = end - start;
  const maxSmall = factorial(span + 1);
  const maxAll = corners ? 7 : 11;
  const field = corners ? 'cp' : 'ep';
  const ours = new Array(span + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= span; i++) ours[i] = i + start;
      let small = index % maxSmall;
      let large = (index / maxSmall) | 0;
      const perm = cube[field];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= span; j++) {
        let k = small % (j + 1);
        small = (small / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(ours, 0, j);
          k--;
        }
      }
      let x = span;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = binom(maxAll - j, x + 1);
          if (large - c >= 0) {
            perm[j] = ours[span - x];
            large -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = binom(j, x + 1);
          if (large - c >= 0) {
            perm[j] = ours[x];
            large -= c;
            x--;
          }
        }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[field];
      for (let i = 0; i <= span; i++) ours[i] = -1;
      let large = 0;
      let small = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            large += binom(maxAll - j, x + 1);
            ours[span - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            large += binom(j, x + 1);
            ours[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = span; j >= 0; j--) {
        let k = 0;
        while (ours[j] !== start + j) {
          rotateLeft(ours, 0, j);
          k++;
        }
        small = (j + 1) * small + k;
      }
      return large * maxSmall + small;
    },
  };
}

// The coordinates: corner twist, edge flip, and the four permutation slices
// the pruning tables are built on.
const COORD = {
  twist: {
    set(cube, twist) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube, flip) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

// The parity of the corner permutation (0 even, 1 odd).
const parityOf = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) {
    for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  }
  return s % 2;
};

// ---------------------------------------------------------------- table sizes and move sets

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;
const N_PARITY = 2;

// How a move changes the corner parity (rows: parity 0, 1; columns: move 0..17).
const PARITY_AFTER = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const PHASE2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_PHASE2 = new Uint8Array(18);
for (const move of PHASE2_MOVES) IN_PHASE2[move] = 1;

// The moves allowed after a move of face f: no face twice running, opposite
// faces only in the order U D, R L, F B. Index 6 is "no previous move".
const FOLLOW1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  }
  return Int8Array.from(out);
});
const FOLLOW2 = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(PHASE2_MOVES.filter(
    (m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3),
  )),
);

const TABLES = {};

// A move table: table[coord * 18 + move] = the coordinate after the move.
function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const multiply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[multiply](FACE_TURNS[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube[multiply](FACE_TURNS[j]);
    }
  }
  return table;
}

// A pruning table by breadth-first search from the solved coordinate 0:
// table[i] = the fewest moves taking coordinate i home (255 = unreached).
function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

// Builds every table once. The merge table joins the two edge slices
// (URtoUL, UBtoDF) into URtoDF, or -1 where they overlap.
export function initTables() {
  if (TABLES.ready) return;
  TABLES.twist = moveTable(true, 'twist', N_TWIST);
  TABLES.flip = moveTable(false, 'flip', N_FLIP);
  TABLES.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  TABLES.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  TABLES.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  TABLES.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  TABLES.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  TABLES.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let bad = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            bad = true;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      TABLES.merge[x * 336 + y] = bad ? -1 : COORD.URtoDF.get(b);
    }
  }
  const allMoves = Array.from({ length: 18 }, (_, m) => m);
  TABLES.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, allMoves, (i, m) => {
    const slice = i % N_SLICE1;
    const twist = (i / N_SLICE1) | 0;
    return TABLES.twist[twist * 18 + m] * N_SLICE1 + ((TABLES.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  TABLES.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, allMoves, (i, m) => {
    const slice = i % N_SLICE1;
    const flip = (i / N_SLICE1) | 0;
    return TABLES.flip[flip * 18 + m] * N_SLICE1 + ((TABLES.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  TABLES.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, PHASE2_MOVES, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (TABLES.URFtoDLF[c * 18 + m] * N_SLICE2 + TABLES.FRtoBR[slice * 18 + m]) * 2 + PARITY_AFTER[parity][m];
  });
  TABLES.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, PHASE2_MOVES, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (TABLES.URtoDF[c * 18 + m] * N_SLICE2 + TABLES.FRtoBR[slice * 18 + m]) * 2 + PARITY_AFTER[parity][m];
  });
  TABLES.ready = true;
}

// ---------------------------------------------------------------- the search

// The shortest solution of `cube` the search finds: phase 1 by iterative
// deepening to the subgroup <U, D, R2, F2, L2, B2>, then for each phase-1
// solution phase 2 inside the moves left. With `first` it stops at its first
// solution (as cubejs's solve does); otherwise it goes on for shorter ones
// until `nodes` are spent. {moves, nodes}; moves null when none fits
// maxLength. The search counts nodes, never the clock, so it is deterministic.
export function solve(cube, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = parityOf(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  // Lower bounds on the moves still needed: phase 1 from (flip, twist, slice),
  // phase 2 from (URtoDF, URFtoDLF, FRtoBR, parity).
  const phase1Bound = (flip, twist, slice) =>
    Math.max(TABLES.sliceFlip[N_SLICE1 * flip + slice], TABLES.sliceTwist[N_SLICE1 * twist + slice]);
  const phase2Bound = (urtodf, urftodlf, frtobr, parity) =>
    Math.max(
      TABLES.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
      TABLES.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity],
    );

  // Depth-first phase 2 from `depth` with `togo` moves left. Returns true on
  // finding a solution, which it leaves in path[depth..depth+togo).
  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return phase2Bound(urtodf, urftodlf, frtobr, parity) === 0;
    if (phase2Bound(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = FOLLOW2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(
        depth + 1, togo - 1,
        TABLES.URtoDF[urtodf * 18 + m],
        TABLES.URFtoDLF[urftodlf * 18 + m],
        TABLES.FRtoBR[frtobr * 18 + m],
        PARITY_AFTER[parity][m],
        (m / 3) | 0,
      )) return true;
      if (stop) return false;
    }
    return false;
  }

  // Try phase 2 after a phase-1 prefix of `d1` moves (path[0..d1)).
  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = TABLES.URFtoDLF[urftodlf * 18 + m];
      frtobr = TABLES.FRtoBR[frtobr * 18 + m];
      parity = PARITY_AFTER[parity][m];
      urtoul = TABLES.URtoUL[urtoul * 18 + m];
      ubtodf = TABLES.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = TABLES.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = phase2Bound(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  // Depth-first phase 1 from `depth` with `togo` moves left, by iterative
  // deepening from the caller. At each leaf in the subgroup, phase 2 runs.
  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (phase1Bound(flip, twist, slice) === 0 && (depth === 0 || !IN_PHASE2[path[depth - 1]])) {
        startPhase2(depth);
      }
      return;
    }
    if (phase1Bound(flip, twist, slice) > togo) return;
    const next = FOLLOW1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1, togo - 1,
        TABLES.flip[flip * 18 + m],
        TABLES.twist[twist * 18 + m],
        (TABLES.FRtoBR[slice * 24 * 18 + m] / 24) | 0,
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, flip0, twist0, slice0, 6);
  }
  return { moves: best, nodes: Math.min(spent, nodes) };
}
