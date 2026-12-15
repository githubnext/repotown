# Design a tile

Use `city.tiles` to replace geometry, not to add an entity, reserve space,
change routing or start work. For example, save this **view** as `pine.json`
to replace each group of trees with one four-sided evergreen:

```json
{
  "kind": "trees",
  "draws": [{
    "mode": "TRIANGLES", "tone": "accent",
    "vertices": [
      -0.3, 0, -0.3,  -0.577, 0.577, -0.577,  0.7, 0.7, 0.7, 1, 0,
       0.3, 0, -0.3,   0.577, 0.577, -0.577,  0.7, 0.7, 0.7, 1, 0,
       0.3, 0,  0.3,   0.577, 0.577,  0.577,  0.7, 0.7, 0.7, 1, 0,
      -0.3, 0,  0.3,  -0.577, 0.577,  0.577,  0.7, 0.7, 0.7, 1, 0,
       0, 0.85, 0,     0, 1, 0,               1, 1, 1, 1, 0
    ],
    "indices": [0,4,1, 1,4,2, 2,4,3, 3,4,0]
  }]
}
```

## Preview before installing

With a [local preview](design.md#modify-the-engine) and Chrome, compare
the installed mesh to the draft. Substitute your server's port:

```sh
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?demo' city town tile kind=trees --out original.png
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?demo' city town tile --tile pine.json --out pine.png
```

In an open tab, call `repotown_city_query` or `RepoTown.query("town", query)`
with `{"what":"tile","kind":"run","state":"failure"}` for a synthetic
sample, or `{"what":"tile","ref":"#2"}` for an actual building. Add `tile`
with the draft **view object** to either query, or pass just `what` and
`tile`. The selector must match. The result includes a 512 × 512 PNG
`dataUrl`, triangle and line counts and the winning `extension:id` (null
for drafts). The CLI saves the PNG and prints metadata instead. The sample
uses the viewer's theme and angle in daylight with still effects and no
sprites, labels or neighbors. It never installs the draft, moves the camera
or steps the world. Scenery samples include the grass base.

To install, use the same view object as `pine` below. Inspect the result
in the town at normal zoom as well as in isolation.

```js
const handle = viewer.ui.install({ version: 1, id: "team.forest", contributes: [
  { id: "pine", point: "city.tiles", view: pine }
] });
// handle.dispose() restores the previous design.
```

## Tile JSON and WebGL layout

- `kind` is one of `hall`, `issue`, `scan`, `advisory`, `feature`, `pull`,
  `run`, `deployment`, `release`, `agent`, `memory`, `dependency`, `portal`,
  `planetarium`, `playbook`, `meeting`, `queue`; the free-lot base `grass`;
  scenery `lawn`, `trees`, `meadow`, `garden`, `parking`; or map terrain
  `open`, `park`, `water`, `plaza`. The `open` prefab uses the unzoned
  [lot style](contributes.md#theme-lots) or seeded scenery over grass. The `park` prefab
  uses `trees` over grass. Replacing either replaces the whole lot.
  Water and plazas cover a full 2 × 2 block.
- For buildings, narrow by `state` and/or `ref` (exact entity ID). Last
  matching entry wins in installation and manifest order. Use each selector
  once per extension. Reload keeps its position; a rejected reload keeps
  the previous geometry. Each contribution replaces the whole tile.
- `draws` holds 1–64 batches. `mode` is `TRIANGLES` or `LINES`. Supply
  interleaved `vertices` as a flat array of **11 floats per vertex**.
  Omit `indices` for `drawArrays` order, or supply zero-based unsigned
  integer indices as for `drawElements`. The renderer expands the indices
  into the existing city buffers and appends `aBorn` at placement. Submit
  whole triples or pairs, up to 93 vertices and 1,024 indices per draw,
  2,048 emitted vertices in total, within the [manifest limits](city.md#ui-extensions).

| Float offsets | Shader attribute | Values |
| --- | --- | --- |
| 0–2 | `aPos` | X and Z from −0.5 to 0.5 about the lot center; Y from 0 (base) to 1 (roof). Terrain is one unit tall. The viewer scales to the footprint and height, fits PRs to their storey, and repeats feature geometry at the lobby and roof when floors intervene. |
| 3–5 | `aNor` | Unit surface normal XYZ, Y up. Duplicate shared positions for sharp edges. |
| 6–9 | `aCol` | RGBA in 0–1. Any alpha below 1 routes the draw to the translucent triangle pass. Lines must be opaque. |
| 10 | `aGlow` | 0 shaded, 1 unlit, −1 night lamp. Values 2–3 use water lighting from shaded to unlit. |

Multiply vertex RGB by a theme `tone`: any [lot tone](contributes.md#theme-lots), `bg`,
`fg`, `muted`, `line`, `ground`, `road`, `building`, `roof`, `park`, or
`state` for the current status color. White preserves the tone. Optionally
blend the tone first with `"mix":{"tone":"fg","amount":0.2}` (amount 0–1).
Keep state cues recognizable without color. No custom shaders or scripts.

See the [built-in manifest](../../../src/engine/ui/tiles.json) (`repotown.tiles`).
The airport and portal use indexed draws. For data-dependent structures
and seeded scenery, `prefab` instead of `draws` selects the corresponding
engine generator by its exact kind. To keep a built-in animation on a
replacement mesh, set `effect` to the matching kind: `portal`, `deployment`,
`dependency`, `pull`, `run`, `agent` or `memory`. Omit it for static geometry.
