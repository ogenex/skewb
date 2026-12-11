# Skewb Solver

A phone-friendly web app: tap in the colours of a scrambled Skewb and it shows
the shortest possible solution (never more than 11 moves), with a step-through
view of each move.

**Live app:** https://ogenex.github.io/skewb/

## How it works

- `src/skewb.js` models the Skewb as 30 stickers and builds the eight moves
  (R, U, L, B and their primes) from 3D rotations, so the move tables are
  derived rather than typed in by hand.
- The top-front-right corner is never moved by these moves, so its colours fix
  which colour each face should end up. The input is relabelled to a standard
  colour scheme, which lets one lookup table serve any way you hold the puzzle.
- Solving is meet-in-the-middle: a table of all ~72,000 positions within 6
  moves of solved is built when the page loads (about 0.1 s), then a search of
  up to 5 moves from the scramble finds where they meet. Since no position
  needs more than 11 moves, the result is always optimal.

## Notation

Each move turns half the puzzle a third of a turn clockwise, as seen looking
straight at the named corner:

| Move | Corner |
| --- | --- |
| R | bottom-right-back |
| L | bottom-left-front |
| U | top-left-back |
| B | bottom-left-back |

## Tests

```
npm test
```

The tests check each move against an independent rotation formula, walk all
3,149,280 positions to confirm the known distance counts (none further than 11
moves), and solve hundreds of random scrambles from different holding angles.

No build step: the site is plain HTML, CSS and JavaScript modules.
