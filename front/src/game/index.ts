// Space shooter "Cube Run" (lazy chunk). Layout:
//   sim/    pure TypeScript simulation (no three, no DOM; deterministic; vitest-tested)
//   input/  RawInput -> SimInput mapping (pure, tested) and the DOM devices
//   view/   three.js arena scene (draws through the cube world's renderer: one WebGL context)
//   host/   GameHost: EngineTakeover, state machine, fixed step, HUD store
//   ui/     React overlay (HUD, pause menu, game over); SpaceGame is the lazy root
// Only pages/Home.tsx loads it, with a dynamic import, once the cube boards the spaceship.
export { default } from "./ui/SpaceGame";
export type { SpaceGameProps } from "./ui/SpaceGame";
