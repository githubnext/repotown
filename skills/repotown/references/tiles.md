# Design a tile

Open **Tile explorer** from Clover's actions and saved searches browser, or
enter `/tiles` in Clover. Use `/tiles trees` to start with a name filter.
Select a tile and, for buildings, a state to preview the currently installed
geometry and its dimensions. This is read-only and works without the SDK.

Select **Download for multicolor 3D printing (3MF)** to save the selected tile
and state. The 3MF file stores a color for each surface, reduced to at most
four so it fits one Bambu Lab AMS. [Print from the command line](#print-from-the-command-line)
or import the file into a slicer. Colors follow the
current theme. One grid cell measures 8 mm, matching the
[physical game](city.md). Thin details such as masts are widened to about 0.7 mm so
a 0.4 mm nozzle can print them; scale the model up for a larger nozzle. Each color change purges filament, so print several copies on one plate
to share the waste. The file is a solid relief of the installed tile's surfaces, so
lines and hidden undersides aren't included, and walls take the roof's color.

The Printables catalog keeps the board and card numbers even when pieces of
the same type and state share a shape. The 3MF pieces are unnumbered, so
print extra copies of shared models as needed. Mona and Ducky use distinct
pawn silhouettes and theme colors on the same 8 mm grid.

## Print from the command line

The mark, tiles and game pieces all contain `Metadata/project_settings.config`
and Bambu triangle paint. No separate download or Studio dialog is needed.
Use a **0.4 mm nozzle, textured PEI plate and Bambu PLA Basic** with one AMS.
The preset uses 0.2 mm layers, no supports and a prime tower for multicolor parts.

In [Printables → Bambu Lab](https://githubnext.github.io/repotown/printables.html#bambu-lab),
choose a model to see its command, download the preset and check the reels.
`Metadata/reels.json` inside each 3MF lists the default tray, target RGB
and a suggested solid PLA Basic reel by name, product color code and swatch.
These are approximate matches, not measured print colors. **All game reels**
and `reels.json` inside the game ZIP group parts by reel code. A reel can
occupy different trays for different parts; this lists colors, not spool quantities.

Copy the **Shop US reels** link to share the selected part's colors, not
the whole town. The short link (for example, `cart.html#10101,10501`)
lists each color with a link to its [US store variant](https://us.store.bambulab.com/products/pla-basic-filament).
Bambu Lab's US store has no link that fills a cart, so open each color, check
the packaging and choose **Add to Cart**. Each color is one 1 kg pack, with a
spool where listed. Refills require reusable spools.

In a source checkout, install `unzip` and [Bambu Studio](https://github.com/bambulab/BambuStudio/releases).
Supported models are `a1mini`, `a1`, `p1s`, `p2s`, `x1`, `x1c` and `x1e`.
Set the paths for your Studio installation, for example:

```sh
export BAMBU_STUDIO=/opt/BambuStudio/AppRun
export BAMBU_PROFILES=/opt/BambuStudio/resources/profiles/BBL
```

### Unattended LAN printing

Install the `bambu` CLI from [bambu-rs](https://github.com/sksat/bambu-rs/releases).
Configure a named LAN printer once (see `bambu config add --help`). Its model
selects the stock machine, process and filament profiles. Keep credentials in
that local profile, not in the 3MF. To start one print on a printer named `desk`:

```sh
node scripts/print-3mf.mjs public/repotown-mark.3mf --printer desk --print
```

**Omit `--print` for an offline preview** of the sliced job and tray mapping.
By default the first color uses tray 0, the second tray 1 and so on. Override
with `--ams-map 3,0,1` for the mark if Black, Mistletoe Green and Pumpkin
Orange are in those trays. The streets and both green blocks share one spool. Use only
trusted RepoTown exports. Check that the printer profile, plate and loaded
reels match and the bed is clear before using `--print`: it uploads and starts
the job without a confirmation prompt.

### Bambu Connect

Install [Bambu Connect](https://wiki.bambulab.com/en/software/bambu-connect)
on the computer running the command. Use your actual printer model instead
of `p1s`. No `bambu-rs` profile is needed.

```sh
node scripts/print-3mf.mjs public/repotown-mark.3mf --connect p1s
```

The command saves a uniquely named `.gcode.3mf` beside the model, prints a
`bambu-connect://import-file` deep link and opens it. Add `--link-only` to
generate the link without launching the app. For an existing slice, paste
the absolute path to the `.gcode.3mf` or `.gcode` into **Printables → Bambu Lab
→ Sliced file** and open or copy the generated link. It points to that file
on your computer, not a web download. Keep the file until the transfer is
complete. If the desktop has no URL handler, import the printed path manually.
Connect supports import, **not automatic start**: select the plate, click
**Print**, check printer, plate and filament mapping, then click **Send**.
Don't combine `--connect` with `--printer`, `--ams-map` or `--print`.

## Replace tile geometry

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

## Propose an alternate design

In [Clover](city.md#clover-console), try `/extension Propose a single evergreen
for each trees tile`. Compare **Current** and **Proposed** at the same scale.
For a proposal that changes several tiles, use **Tile to compare** to inspect
each one. **Install extension** or **Reload extension** applies the whole
proposal. **Dismiss** keeps the installed designs.

Alternates inherit the target's width, depth and height. For example, the
airport always occupies 6 × 2 units. Use the normalized coordinates below
even for a wide tile. The validator rejects vertices outside the envelope
and fields that try to resize it. A smaller detail can leave space unused.

## Preview before installing

With a [local preview](design.md#modify-the-engine) and Chrome, compare
the installed mesh to the draft. Substitute your server's port:

```sh
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?demo' city town tile kind=trees --out original.png
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?demo' city town tile --tile pine.json --out pine.png
```

In an open tab, pass the following JSON to the WebMCP tool
`repotown_city_query`. Supply the **view object**, not a file name or an
extension manifest. This example renders a single triangle:

```json
{
  "what": "tile",
  "tile": {
    "kind": "trees",
    "draws": [{
      "mode": "TRIANGLES", "tone": "ok",
      "vertices": [
        -0.3, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0,
         0.3, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0,
         0, 0.8, 0, 0, 0, 1, 1, 1, 1, 1, 0
      ]
    }]
  }
}
```

WebMCP returns a 512 × 512 PNG as an `image` content block (`mimeType`:
`image/png`, `data`: raw base64). Add `"compare":true` beside `what` for
two images at the same scale, current first and proposed second.
`structuredContent` includes the target `dimensions`, triangle and line
counts and the winning `extension:id` (null for drafts).
`RepoTown.query("town", query)` accepts the same input and returns `dataUrl`
and, for comparisons, `currentDataUrl`. The CLI saves the PNG to disk.

Use `{"what":"tile","kind":"run","state":"failure"}` for a synthetic
sample or `{"what":"tile","ref":"#2"}` for an actual building. Add `tile`
to either query for a draft matching that selector. A draft with its own
`ref` uses that building's current state and dimensions, including production
conditions for the simulated airport. Previews use the viewer's theme
and angle in daylight with still effects and no sprites, labels or neighbors.
They never install the draft, move the camera or step the world. Scenery
samples include the grass base.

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
  `planetarium`, `observatory`, `soc2`, `playbook`, `meeting`, `queue`; the free-lot base `grass`;
  scenery `lawn`, `trees`, `meadow`, `garden`, `parking`; or map terrain
  `open`, `park`, `water`, `plaza`. The `open` prefab uses the unzoned
  [lot style](contributes.md#theme-lots) or seeded scenery over grass. The `park` prefab
  uses `trees` over grass. Replacing either replaces the whole lot.
  Water and plazas cover a full 2 × 2 block.
- The [SOC 2 goal](city.md#soc-2-goal) adds a `soc2` audit archive to the
  view. Its drawers open for `review`, leave empty bays for `unknown` and
  close for `clear`. None of these states certifies compliance.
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
