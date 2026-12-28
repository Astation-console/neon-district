# NEON DISTRICT — Vice Coast

A mobile-first browser-based 3D city exploration prototype built with Three.js.

## Play online

https://astation-console.github.io/neon-district/

## Version 3.0 remake

- Replaced overlapping title/recovery menus with one source of truth: one menu, one set of buttons, one game-state controller.
- The **NOWA GRA** action resets the save, restores the player to a safe street spawn, snaps the third-person camera into its correct follow position, then hides the title screen and enables the HUD.
- The **KONTYNUUJ** action resets the camera first and then restores the saved player position (the previous order accidentally overwrote the loaded position).
- Rebuilt the camera follow system with a deliberate third-person distance, smooth follow and building-bound collision checks. The camera is snapped to the safe position at game start, rather than interpolating from the menu flyover.
- Rebuilt the city grid, roads, crosswalks, illuminated windows, rooftop details, downtown park, palms, street lamps and moving traffic.
- Reduced excessive draw calls for road markings and limited real point lights for better mobile performance.
- Rebuilt the responsive title screen, settings panel, pause screen, HUD and touch controls.
- The Jason Duval GLB in `assets/` is loaded asynchronously. If it fails, a fallback player remains available so the game can still be started.
- Procedural animation is applied to the supplied rig. The supplied GLB contains a skeleton but no baked animation clips.

## Gameplay

- Third-person free roam in a procedural Vice Coast city.
- Walking, running and jumping.
- Building-footprint collision and camera obstruction checks.
- Moving traffic, palm-lined streets, downtown park and crosswalks.
- Five glowing delivery pickups with cash rewards.
- Minimap, district name, game clock, pause/settings and local save.

## Controls

### Desktop
- `W A S D` or arrow keys — move.
- Mouse — look around (click the game view to lock the cursor).
- `Shift` — run.
- `Space` — jump.
- `E` / `F` — collect a nearby delivery.
- `Esc` — pause/resume.

### iPhone / tablet
- Direction pad — move.
- Drag on the right side of the game view — rotate the camera.
- **BIEG** — run.
- **SKOK** — jump.
- **UŻYJ** — collect a nearby delivery.
- Pause button — open pause menu.

## Project structure

- `index.html` — the single menu, overlays, HUD and touch controls.
- `styles.css` — responsive visual design and all screen states.
- `src/main.js` — Three.js world, Jason loading, controls, camera, missions and saves.
- `assets/` — Jason Duval model and embedded textures.

## Project status

This is an evolving indie prototype, not a finished commercial-scale open world. The 3.0 remake was syntax-checked and its GitHub Pages deployment is checked through Actions; final interactive testing should still be done on the target iPhone.
