# NEON DISTRICT — Vice Coast

A browser-based third-person 3D city exploration game built with Three.js.

## Play online

https://astation-console.github.io/neon-district/

## Version 2.0 work

- Uses the Jason Duval GLB stored at `assets/grand_theft_auto_vi_-_jason_duval_model_rip.glb`.
- Waits for the character asset to finish loading before dismissing the startup screen.
- Procedural walk/run posing is driven by the GLB's ValveBiped skeleton. The supplied GLB contains a rig but no baked animation clips.
- Camera follow uses a stable third-person offset and checks building bounds to avoid placing the camera through towers.
- Movement uses acceleration and deceleration rather than immediate full-speed changes.
- Updated Vice Coast lighting, building facade details, balcony sections, palms and street-light pools.
- Rebuilt the title screen, settings panel, pause screen, HUD and iPhone touch layout.

## Current gameplay systems

- Procedural downtown grid with roads, intersections, crosswalks, illuminated windows, rooftop equipment and storefront signs.
- Central pocket park with a fountain and benches.
- Third-person movement, running, jumping and camera look.
- Building footprint collision.
- Moving low-poly traffic.
- Five collectible delivery beacons, cash rewards and local save data.
- Minimap, district label, in-game clock, pause menu and graphics settings.
- Touch controls for movement, running, jumping, camera and interaction.

## Controls

### Desktop
- `W A S D` or arrow keys — move.
- Mouse — look around (click the 3D view to lock the cursor).
- `Shift` — run.
- `Space` — jump.
- `E` — collect a delivery beacon when nearby.
- `Esc` or `P` — pause.

### iPhone / tablet
- Direction pad — move.
- Drag on the 3D view — rotate the camera.
- **BIEG** — run.
- **SKOK** — jump.
- **UŻYJ** — collect a nearby delivery beacon.

## Run locally

Serve the repository root with a static web server, then open its local URL. Three.js and the display fonts load from CDNs, so internet access is required.

## Project structure

- `index.html` — game interface and overlays.
- `styles.css` — title screen, menus, HUD and responsive touch interface.
- `src/main.js` — 3D world, character rig, controls, traffic, missions and save system.
- `assets/` — Jason Duval character model and its embedded textures.

## Project status

This is an expanding indie prototype, not a finished commercial-scale open world. Version 2.0 is a substantial prototype pass; gameplay and visuals still need hands-on testing on target devices.
