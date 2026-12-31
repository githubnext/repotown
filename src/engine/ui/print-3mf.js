import { zip } from "./zip.js";

// Bambu's unsplit triangle codes for extruders 1–4, in palette order.
const PAINT = ["4", "8", "0C", "1C"];
// Colors closer than this (in 8-bit RGB) aren't worth a filament change.
const SIMILAR = 12;

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Reduce vertex colors to at most four. The `fixed` colors come first and never merge with each other. */
export function printPalette(colors, fixed) {
  const rgb8 = (source, i = 0) => [0, 1, 2].map(j => Math.round(Math.min(1, Math.max(0, source[i + j])) * 255));
  const groups = new Map(), keys = [];
  const add = rgb => {
    const key = rgb.join();
    if (!groups.has(key)) groups.set(key, { rgb, count: 0, members: [key] });
    groups.get(key).count++;
    return key;
  };
  for (const color of fixed) add(rgb8(color));
  const pinned = groups.size;
  for (let i = 0; i < colors.length; i += 3) keys.push(add(rgb8(colors, i)));
  const clusters = [...groups.values()];
  // Square-root area keeps small accents, such as a state light, from vanishing into large roofs.
  const cost = (a, b) => {
    const u = Math.sqrt(a.count), v = Math.sqrt(b.count);
    return distance(a.rgb, b.rgb) ** 2 * u * v / (u + v);
  };
  while (clusters.length > 1) {
    let best = Infinity, from = 0, to = 0;
    for (let i = 0; i < clusters.length; i++) for (let j = Math.max(i + 1, pinned); j < clusters.length; j++) {
      const similar = distance(clusters[i].rgb, clusters[j].rgb) < SIMILAR;
      if (!similar && clusters.length <= PAINT.length) continue;
      const price = similar ? -1 / (1 + cost(clusters[i], clusters[j])) : cost(clusters[i], clusters[j]);
      if (price < best) { best = price; from = j; to = i; }
    }
    if (best === Infinity) break;
    const [a, b] = [clusters[to], clusters[from]];
    // Keep a color the tile really uses rather than an average. Fixed colors stay first.
    clusters[to] = { rgb: to >= pinned && b.count > a.count ? b.rgb : a.rgb, count: a.count + b.count, members: [...a.members, ...b.members] };
    clusters.splice(from, 1);
  }
  const index = new Map(clusters.flatMap(({ members }, i) => members.map(key => [key, i])));
  return {
    palette: clusters.map(({ rgb }) => `#${rgb.map(n => n.toString(16).padStart(2, "0")).join("").toUpperCase()}FF`),
    indices: keys.map(key => index.get(key)),
  };
}

/** Printer-independent settings. The CLI supplies machine and filament profiles from Studio. */
export function bambuSettings(colors) {
  if (!Array.isArray(colors) || !colors.length || colors.length > PAINT.length ||
      !colors.every(color => typeof color === "string" && /^#[0-9A-F]{6}$/.test(color)))
    throw new Error("Expected one to four Bambu filament colors");
  return {
    filament_colour: colors,
    filament_type: colors.map(() => "PLA"),
    nozzle_diameter: ["0.4"],
    curr_bed_type: "Textured PEI Plate",
    layer_height: "0.2",
    enable_support: "0",
    enable_prime_tower: colors.length > 1 ? "1" : "0",
    // Studio's default Y of 220 mm puts the tower outside an A1 mini plate.
    wipe_tower_x: ["15"],
    wipe_tower_y: ["120"],
  };
}

/** Write one closed solid with a color per triangle, using the 3MF core and materials specifications. */
export function threeMf(palette, facets) {
  const ids = new Map(), vertices = [], triangles = [];
  const vertex = point => {
    const xml = `<vertex x="${point[0].toFixed(4)}" y="${point[1].toFixed(4)}" z="${point[2].toFixed(4)}"/>`;
    if (!ids.has(xml)) { ids.set(xml, vertices.length); vertices.push(xml); }
    return ids.get(xml);
  };
  // Keep standard corner colors for other readers; Studio's CLI uses paint_color.
  facets((a, b, c, color) => triangles.push(
    `<triangle v1="${vertex(a)}" v2="${vertex(b)}" v3="${vertex(c)}" pid="1" p1="${color}" p2="${color}" p3="${color}" paint_color="${PAINT[color]}"/>`));
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const model = `${xml}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
<metadata name="Application">RepoTown</metadata>
<resources><m:colorgroup id="1">${palette.map(color => `<m:color color="${color}"/>`).join("")}</m:colorgroup>
<object id="2" type="model" pid="1" pindex="0"><mesh><vertices>
${vertices.join("\n")}
</vertices><triangles>
${triangles.join("\n")}
</triangles></mesh></object></resources>
<build><item objectid="2"/></build></model>`;
  const settings = bambuSettings(palette.map(color => color.slice(0, 7)));
  const types = `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/json"/></Types>`;
  const rels = `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zip([
    { name: "[Content_Types].xml", file: new Blob([types]) },
    { name: "_rels/.rels", file: new Blob([rels]) },
    { name: "3D/3dmodel.model", file: new Blob([model]) },
    { name: "Metadata/project_settings.config", file: new Blob([JSON.stringify(settings, null, 2)]) },
  ], "model/3mf");
}
