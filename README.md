# Rubik's Cube solver — twelve views, one short answer

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/rwnliwan/rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/rwnliwan/rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)

Entry for [rubiks-cube-solver-01-run-20261129](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
($175, 29 November 2026): a program that answers a set of 10 scrambled cubes
in one run, as short as it can, in the half-turn metric.

## How it works

The solver is Herbert Kociemba's two-phase algorithm (`cube.mjs` /
`twophase.mjs`, ported from cubejs 1.3.2, MIT — see NOTICE). The house
baseline takes the first solution of one view, about 21 moves. This entry
searches each cube in **twelve views** and keeps the shortest answer:

- **Three whole-cube rotations** (`rotations.mjs`), one per two-phase axis.
  Phase 1 only turns U and D by quarters, so which physical axis plays U/D
  decides how hard a cube is for the search. A rotation relabels the faces
  (built from the 3D coordinates of the 54 facelets), which keeps the result
  a valid cube.
- **Four symmetries per axis** — the cube itself, its inverse, its left-right
  mirror and the mirror's inverse — each an exact symmetry, so a solution of
  a view maps back to a solution of the cube.

Each view gets a fixed node budget (2M nodes); the first view stops at its
first solution and later views only run for shorter ones. A cube is done once
a 16-move answer is found. Every candidate is verified against the cube
itself before it is kept. The search counts nodes, never the clock, and the
whole set is capped at 500M nodes (at most 240M on any set), so two runs
write identical bytes and the 60-second wall is never approached.

## Measured on the practice set

| solver | score | moves (i001–i010) | time |
|---|---|---|---|
| house baseline two-phase 1.0.0 | 564,967 | 21, 21, 22, 22, 21, 22, 22, 22, 21, 21 | 1.9 s |
| four views, 20M nodes/view | 689,828 | 16, 18, 18, 20, 19, 19, 20, 19, 20, 20 | 31.3 s |
| **this entry: twelve views, 2M nodes/view** | **715,552** | **16, 19, 18, 20, 17, 19, 20, 19, 20, 17** | **13.8 s** |

Two things that did *not* work, measured and dropped: ordering moves by the
child's heuristic distance (same lengths, ~2× slower per node) and deepening
views to 6M nodes after a 2M probe (identical moves, 2.4× the time). The
search saturates: twelve views at 2M, 3M and 5M nodes find exactly the same
answers.

## Run it

```sh
MAKEFUN_INPUT_DIR=<dir with i001/cube.txt …> \
MAKEFUN_OUTPUT_DIR=<dir for i001/solution.txt …> \
node main.ts
```

Node 22, no dependencies, no network, no clock reads. Reads
`$MAKEFUN_INPUT_DIR/<id>/cube.txt`, writes
`$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (UTF-8, moves separated by spaces).

## Files

- `main.ts` — entrypoint: I/O, the twelve-view schedule, verification.
- `rotations.mjs` — whole-cube rotations: one per two-phase axis.
- `cube.mjs` — the cubie model and face turns.
- `twophase.mjs` — the two-phase search, tables and pruning.
- `LICENSE` (MIT), `NOTICE` (cubejs attribution).

## Licence

MIT — see `LICENSE`. The two-phase solver derives from cubejs 1.3.2 (MIT);
see `NOTICE` for its copyright and licence.
