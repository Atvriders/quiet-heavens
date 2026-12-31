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
| `scene.ts`, `island.ts`, `Stage.ts` | Round 4 scene updates, interpolation, crowds, selection, camera control, depth ordering and the PixiJS lifecycle |
| `depth.ts`, `readability.ts` | Stable depth ordering, harvest stages, rider grouping and free ground for animals |
| `director.ts` | Event subjects, priorities and timing for the automatic camera |
| `bubbles.ts` | Speaker priority, head clearance and collision checks against the visible controls |

## Using the map

- Drag to pan. Scroll or pinch to zoom. Arrow keys pan and the plus and minus keys zoom.
- Press I, Home or 0 for the island, M for the meadow and V for the most inhabited eight by eight tiles.
- Click a person to inspect them. Click again where figures overlap to cycle through candidates. Double-click a person for a close view.
- Press P to frame the selected person and F to follow. Reduced motion makes camera changes immediate, removes idle motion and shortens the visual movement of effects.
- Press A to watch events. C hides the controls. Escape or a tap restores them.

The camera and hit testing use CSS pixels. The renderer uses a separate resolution for the backing canvas. Shared-tile offsets affect drawing and picking only. While somebody writes, a screen with more than one pixel to a CSS pixel is drawn at one when a picture costs more than 70 ms there, because every letter waits for the picture. It is sharp again 1.5 s after the last letter. The terrain cache covers the viewport with a margin. A 16 million pixel cache holds reusable drawings including the phases of walking and working. A second cache holds up to 12 million pixels of scenery at device resolution. Both discard the least recently used images first. At island scale a change in the camera, season, resource nodes, selected silhouette or town footprint invalidates the visible vegetation. At the widest zoom consecutive static layers share a bitmap. An actor or animated layer always breaks that group. Ordering by projected foot height on every frame lets a walker pass behind a tree and in front of a hut. Moving the camera never changes a tile's hit coordinates. A large move fades between endpoints so that people never glide across the whole island.

## Data boundary

The stage is a read-only consumer. The socket provides the scene. The page uses projected heads and the bounds of its floating controls to place up to six speech bubbles. A selected speaker takes priority. The renderer shows the number asleep on the door of a hut and lets a player select the people inside. The clock changes the direction of shadows. Only lit structures and actual wildfires illuminate the night, and the star field is reflected on open water.

The client uses the v1.3 SceneMsg and SceneRows contract. A full scene after hello replaces all prior detail even while paused. Deltas replace complete rows by ID, remove listed IDs and replace wildfires when provided. Without scene data each herd has a single representative, personal clothing colours remain visible, and fire pits stay unlit. Unaffiliated buildings use ochre trim.

## From the island to the page

The portrait on the card and in Voice uses the same drawing routines as the figure on the map. The shaping dialog shows a profile until the simulation assigns an appearance. The world chooser reads tiles from each saved map.

Watch events picks a subject from a simulation event and holds each shot for at least 8.5 seconds. A birth uses the mother. A discovery qualifies only on its first occurrence. Manual camera movement ends automatic framing. Cinema hides the interface without changing the simulation speed.

The age clock reads server progress. The summary uses the starting population and the final count, with links into the Chronicle, Ledger and saved person records. The client does not simulate the missing years.

## Atlas, construction and sound

The atlas projects each settlement and structure from its tile, uses the renderer’s water path for
the weather layer and follows each living person on the map. Language scores use the selected
community as the listener. Community awareness shows the highest observed individual level.
The community comparison charts use only local faith and population readings.

Buildings use construction stages from reported progress. Fields and hulls have their own forms.
The site inspector accepts optional delivery counts. Missing counts stay blank. Walking figures
carry the dominant inventory item from the scene when the drawing supports it.

**Forecast** starts a Web Audio context on request. Local noise buffers respond to the sky,
wind strength and distance from the camera to rivers and lit fires. Leaving the world or switching
sound off closes the context. A hidden tab fades out.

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

The existing Node 24 build includes the visual code in the Vite client bundle. PixiJS uses its CSP-compatible canvas path with local drawing primitives. It requires no new dependency, production native module, network asset, worker, volume, container port or change to the Dockerfile. Release checks still need the project's AMD64 and ARM64 image builds.

## Reading the island

The atlas uses the simulation's square distance rule for claims. It projects corners through
the same camera as people and structures. A settlement without a recorded radius has no outline.
Landmarks link only to the event IDs supplied with their pins. Family relationships, names
and death dates can come from older saves. A missing relative stays unknown.

Ordinary fights use both participants in the caption. The event camera follows the recorded
initiator. Calendar dates in the Chronicle come from the event record, including across an era.
