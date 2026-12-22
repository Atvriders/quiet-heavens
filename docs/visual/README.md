# Quiet Heavens world renderer

## Art direction and licence

The island should read at three distances. At the widest view the coast, river, high peaks and violet tree orient the player. At village scale, split silhouettes, cast shadows and roof shapes distinguish families and buildings. Up close, clothing, faces, hand positions and tools show what people are doing. Sunlit surfaces face the upper left. The palette uses turquoise water, ochre banks and spring greens, with violet and gold reserved as cues for the Murmur and Herald.

All new artwork consists of original drawing instructions under the repository's MIT licence. No reference frames, character art, downloaded images, fonts, textures or audio are bundled. The browser draws the artwork from state that the game already sends. Eco and AI worlds use the same code.

| Source in `packages/client/src/render/` | How the art is made |
| --- | --- |
| `paint.ts`, `camera.ts` | Canvas paths, colour mixing, seeded sampling, reusable bitmap stamps and the 64 by 32 isometric projection |
| `terrain.ts` | Smoothed paths along the edges of biome masks, shallow water bands, ground details, fords and the exposed signature stones |
| `flora.ts` | Layered leaves, branches, mountain facets, rocks and landmarks drawn from the map seed |
| `figures.ts`, `humans.ts` | Articulated hands, legs and heads with inherited appearance, age, roles, activity and event poses |
| `wildlife.ts` | Original deer, goat and wolf silhouettes with articulated necks and legs |
| `architecture.ts`, `structures.ts` | Isometric walls, roof facets, boats, objects, construction frames, damage marks and footprints for 23 types |
| `atmosphere.ts`, `murmur.ts` | Calendar lighting, masked light near fires, weather particles, the world's star field, the Murmur and the Herald |
| `scene.ts`, `island.ts`, `Stage.ts` | Optional display data, interpolation, crowds, selection, camera control, depth ordering and the PixiJS lifecycle |

## Using the map

- Drag to pan. Scroll or pinch to zoom. Arrow keys pan and the plus and minus keys zoom.
- Press Home or 0 to frame the island. Press M to look at the meadow.
- Click a person to inspect them. Click again where figures overlap to cycle through candidates. Double-click a person for a close view.
- Follow a person from the inspector. Reduced motion makes camera changes immediate, removes idle motion and shortens the visual movement of effects.

The camera and hit testing use CSS pixels. The renderer uses a separate resolution for the backing canvas. Shared-tile offsets affect drawing and picking only. The terrain cache covers the viewport with a margin. A bounded cache stores scenery, structures and distant or resting figures. A large move fades between endpoints so that people never glide across the whole island.

## Data boundary

The stage is a read-only consumer. The only UI connection added is forwarding messages from the existing world socket. The original DOM pins, speech bubbles and notices remain in place.

The v1.2 server can run without the optional `scene` message. In that case the renderer shows a single animal per herd, uses individual clothing colours, and leaves unknown fire state unlit. No guessed inventory, health or emotion is added. The temporary adapter in `scene.ts` applies whole changed rows keyed by ID and an optional `removed` map of ID arrays. It treats a supplied wildfire list as a replacement. A full message clears stale data. The adapter and synthetic fixtures must be checked against the released v1.3 contract before merging. The field sprite represents the kind of structure and does not indicate crop maturity.

## Reproduction on Node 24

From a fresh checkout run the following commands.

```sh
npm ci
npm run sweep
npm run lint
npm run typecheck
npm test
npm run build
npm run e2e
npm run eco:check
node scripts/visual/check.mjs
```

The standard browser suite uses port 3160. Its existing Herald test writes a screenshot under `evidence/`. Use a disposable checkout to avoid changing tracked evidence. The separate visual check uses loopback port 3189 and a new temporary Eco database. It tests the served bundle under the real content security policy. It creates two founders on one tile, saves, exports and imports their world, then compares the reduced-motion meadow before and after zooming. It also checks that both founders can be selected.

The visual check writes PNGs under `.tmp/visual/`. The island, meadow and founders are real game captures. Files ending in `-fixture.png` use a browser-only socket replay with staged positions, weather and optional scene information. The 300-person case measures idle animation callbacks for three seconds in headless Chromium with software rendering. It is separate from the ten-second 60-person simulation test at 20×. Frame rates depend on the machine.

## Container build

The existing Node 24 build includes the visual code in the Vite client bundle. PixiJS uses its CSP-compatible canvas path with local drawing primitives. It requires no new dependency, production native module, network asset, worker, volume, container port or change to the Dockerfile. The preview script uses the repository's existing development dependencies. Release checks still need the project's AMD64 and ARM64 image builds.
