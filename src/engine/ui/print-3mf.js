import { zip } from "./zip.js";

// One Bambu Lab AMS holds four filaments.
const FILAMENTS = 4;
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
      if (!similar && clusters.length <= FILAMENTS) continue;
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

/** Write one closed solid with a color per triangle, using the 3MF core and materials specifications. */
export function threeMf(palette, facets) {
  const ids = new Map(), vertices = [], triangles = [];
  const vertex = point => {
    const xml = `<vertex x="${point[0].toFixed(4)}" y="${point[1].toFixed(4)}" z="${point[2].toFixed(4)}"/>`;
    if (!ids.has(xml)) { ids.set(xml, vertices.length); vertices.push(xml); }
    return ids.get(xml);
  };
  // Bambu Studio matches the literal m: prefix and expects a color on every corner.
  facets((a, b, c, color) => triangles.push(
    `<triangle v1="${vertex(a)}" v2="${vertex(b)}" v3="${vertex(c)}" pid="1" p1="${color}" p2="${color}" p3="${color}"/>`));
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
  const types = `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels = `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zip([
    { name: "[Content_Types].xml", file: new Blob([types]) },
    { name: "_rels/.rels", file: new Blob([rels]) },
    { name: "3D/3dmodel.model", file: new Blob([model]) },
  ], "model/3mf");
}
