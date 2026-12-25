# True Vertical Depth
A scroll-driven WebGL site about petroleum engineering. Scroll is depth: down as the drill bit, back up as the oil.

- `npm install`, then `npm run dev` to work on it
- `npm run build` writes the deployable site to `docs/`
- `npm run single` also writes `true-vertical-depth.html`, one file that opens by double-click
- `npm test` checks the engineering model

`src/physics.js` holds every equation and well number, `src/world.js` the 3D scene, `src/instruments.js` the interactive charts, and `src/main.js` the camera and scroll timeline (table `T`).

## Publishing
GitHub Pages serves the `docs/` folder: Settings → Pages → Deploy from a branch → `main`, `/docs`. Run `npm run build` and commit `docs/` after each change.
