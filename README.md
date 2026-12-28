# NEON DISTRICT — Vice Coast

A browser-based third-person 3D city exploration game built with Three.js. This repository is a playable prototype and an active foundation for a larger open-world project.

## Play online

After GitHub Pages is enabled for the `main` branch and repository root, the game is served from:

https://astation-console.github.io/neon-district/

## Current systems

- A procedural city grid with varied building heights, lit windows, rooftop equipment, neon storefront signs, sidewalks, intersections and crosswalks.
- A central pocket park with a fountain, benches and trees.
- Third-person character with separate articulated body parts, walk/run cycles and jumping.
- Follow camera with mouse-look on desktop and drag-look on touch screens.
- Collision against building footprints.
- Moving street traffic with individual low-poly cars, headlights, tail lights and wheels.
- Five glowing delivery beacons, a cash reward loop and a local save slot.
- Minimap, live district label, in-game clock, pause menu and graphics settings.
- Responsive touch controls for movement, running, jumping and interaction.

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

Serve the repository root with any static web server. For example:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

The game imports Three.js from jsDelivr and uses Google Fonts, so an internet connection is required. No build step is needed.

## Project structure

- `index.html` — game interface and overlays.
- `styles.css` — menus, HUD and responsive touch interface.
- `src/main.js` — 3D world, controls, traffic, missions and save system.

## Project status

This is an expanding indie prototype, not a finished commercial-scale open world. Models and city assets are generated procedurally in the browser; later releases can replace and extend them with custom authored assets.
