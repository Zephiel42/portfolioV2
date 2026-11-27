// "Voyage", the space flight game launched from the cube's spaceship (lazy chunk). Layout:
//   sim/    pure TypeScript simulation: track, pace, sectors, director, ship, collisions, score
//           (no three, no DOM; deterministic; vitest-tested, with a fairness solver)
//   input/  RawInput -> SimInput mapping (pure, tested) and the DOM devices
//   audio/  Web Audio synth (engine drone, sector pads, chimes, whooshes; no files)
//   view/   three.js voyage scene (draws through the cube world's renderer: one WebGL context)
//   host/   GameHost: EngineTakeover, state machine, fixed step, HUD store
//   ui/     React overlay (HUD, pause menu, result screen); SpaceGame is the lazy root
// Only pages/Home.tsx loads it, with a dynamic import, once the cube boards the spaceship.
export { default } from "./ui/SpaceGame";
export type { SpaceGameProps } from "./ui/SpaceGame";
