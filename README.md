# True Vertical Depth
A scroll-driven WebGL site about petroleum engineering. Scroll is depth: down as the drill bit, back up as the oil.

- `npm install`, then `npm run dev` to work on it
- `npm run build` writes the deployable site to `docs/`
- `npm test` checks the engineering model

`src/physics.js` holds every equation and well number, `src/world.js` the 3D scene, `src/assets.js` loads the scanned materials, `src/sound.js` synthesises the audio, `src/instruments.js` the interactive charts, and `src/main.js` the camera and scroll timeline (table `T`).

## Credits
Rock, metal, seabed and sky captures in `public/tex` are from [Poly Haven](https://polyhaven.com) (CC0): dark_rock_02, dry_riverbed_rock, cliff_side, marble_cliff_04, brown_mud_dry, rusty_metal_04, blue_metal_plate, rock_boulder_dry, kloppenheim_06_puresky, belfast_sunset_puresky. They were resized and repacked. The sea surface is computed.

## Publishing
GitHub Pages serves the `docs/` folder: Settings → Pages → Deploy from a branch → `main`, `/docs`. Run `npm run build` and commit `docs/` after each change.
