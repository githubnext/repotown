# GitHub branding for RepoTown

RepoTown uses GitHub's visual identity, not a separate game brand. Use
[GitHub colors](https://brand.github.com/foundations/color) and
[typography](https://brand.github.com/foundations/typography) for RepoTown titles
and artwork, and [Primer](https://primer.style/foundations/color) for product UI.
These instructions adapt [Cracktro's brand guide](https://github.com/githubnext/cracktro/blob/main/skills/cracktro/brand.md).

## Color and effects

- Start with a neutral canvas and text. Choose one accent per panel or dialog.
  Add another hue only for a state or comparison. Keep UI treatments to three
  non-neutral hues at most; don't suppress repository states in the city or legend.
- Reuse the [theme tokens](city.md#theme) (`--ui-*` and `--city-*`) rather
  than hard-coding colors in components. Preserve host and high-contrast overrides.
- Reserve the wider brand spectrum for illustrations. Keep headings, controls,
  borders, progress bars and backgrounds solid or within a single hue. Never
  use rainbow gradients. Keep glows in the element's hue, with an alpha byte
  no higher than `55` in `#RRGGBBAA`. Never stack different glow colors.
- Use GitHub green as RepoTown's primary brand accent. For title emphasis
  and artwork, use the green ramp `#bfffd1`, `#8cf2a6`, `#5fed83`, `#0fbf3e`,
  `#08872b`, `#0a241b` and neutral grays `#f2f5f3`, `#e4ebe6`, `#b6bfb8`,
  `#909692`, `#232925`, `#101411`. Keep other illustration gradients within
  one [Primer Brand scale](https://primer.style/brand/primitives/color).

## Primer palette

Use these defaults when defining themes. Keep the city's state meanings stable:

| Role | Dark | Light |
| --- | --- | --- |
| Canvas | `#0d1117` | `#ffffff` |
| Inset or card | `#151b23`, `#161b22` | `#f6f8fa` |
| Border | `#3d444d`, `#30363d` | `#d1d9e0` |
| Heading | `#f0f6fc` | `#1f2328` |
| Body | `#e6edf3` | `#1f2328` |
| Secondary | `#c9d1d9` | `#424a53` |
| Muted or draft | `#9198a1`, `#8b949e` | `#59636e` |
| Links, information, allowed | `#4493f8`, `#79c0ff` | `#0969da` |
| GitHub, open, success | `#3fb950`, `#7ee787` | `#1a7f37` |
| Attention or running | `#d29922`, `#e3b341` | `#9a6700` |
| Warning or blocked | `#db6d28`, `#ffa657` | `#bc4c00` |
| Danger or failure | `#f85149`, `#ff7b72` | `#d1242f` |
| Merged, closed, agents or Copilot | `#ab7df8`, `#d2a8ff` | `#8250df` |

Never distinguish states by red and green alone. Prefer blue and orange for
allowed versus blocked, and pair color with a label, Octicon or shape.

## Titles and type

- Use Mona Sans for headings and body through `--display` and `--sans`, and
  Monaspace Neon for code, labels and data through `--mono`. Keep system
  fallbacks so RepoTown works offline.
- Default to a solid heading at weight 700 and width 100. Accent at most one
  word or short phrase. A single-hue gradient may fade to the heading color.
- Keep Mona Sans at normal width without extra letter spacing. Disable
  ligatures in headings and body copy. Reserve tracking and uppercase monospace
  for single-line labels. Use `#9198a1` on dark or `#424a53` on light for
  short labels above titles.
- Move text as a line, not a wave. Individual letters can animate into place
  but must stay still once they land.

Preview changed UI in dark and light themes. Check contrast against the actual
background, including translucent panels over the city: at least **7:1** for
body text and **4.5:1** for muted text.

For [declarative data displays](contributes.md#accessible-colors-and-data),
check all four skins and forced colors. WCAG 2.2 AA requires at least **4.5:1**
for normal text, **3:1** for large text (18 pt, or 14 pt bold) and **3:1**
for meaningful graphical elements against adjacent colors. Inspect the
final pixels after opacity, tint, lighting and compositing. Separate data
marks with an opaque rim where the scene varies. Labels, shapes, values and
keyboard-accessible lists must convey the same information without color.
Color vision simulations are regression aids, not proof of accessibility.
See [WCAG 2.2](https://www.w3.org/TR/WCAG22/),
[Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
and [Cividis](https://doi.org/10.1371/journal.pone.0199239).
