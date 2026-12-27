// Dimensions in hundredths of a lot. Parts share a vertical interval and an X/Z centre;
// the highest part sets the picking, camera and sign envelope, not just the eaves.
const block = (bottom, top, width, depth, x = 0, z = 0, finish = "wall") =>
  ({ shape: "box", bottom, top, width, depth, x, z, finish });
const gable = (...args) => ({ ...block(...args), shape: "gable" });
const disc = (bottom, top, radius, x = 0, z = 0, finish = "rim", hole = 0) =>
  ({ shape: "ring", bottom, top, radius, x, z, finish, hole });
const peak = (bottom, top, radius, x = 0, z = 0, finish = "rim") =>
  ({ ...disc(bottom, top, radius, x, z, finish), shape: "pyramid" });
const dome = (bottom, top, radius, x = 0, z = 0, finish = "glass") =>
  ({ ...disc(bottom, top, radius, x, z, finish), shape: "dome" });
const stroke = (bottom, top, x, z, endX, endZ, width, finish = "rim") =>
  ({ shape: "bar", bottom, top, x, z, endX, endZ, width, finish });

// Ribbon windows, projecting cornice and flat roof. Stack or offset the wings for setbacks.
function wing(bottom, top, width, depth, x = 0, z = 0, floors = 1) {
  const pitch = (top - bottom - 4) / floors;
  return [block(bottom, top - 4, width, depth, x, z),
    ...Array.from({ length: floors }, (_, i) =>
      block(bottom + pitch * (i + .25), bottom + pitch * (i + .78), width + 1, depth + 1, x, z, "glass")),
    block(top - 4, top, width + 5, depth + 5, x, z, "roof")];
}
function house(eaves, ...fixtures) {
  const parts = [...wing(4, eaves, 72, 62), ...fixtures.flat(2)];
  return { parts, height: Math.max(...parts.map(p => p.top)) / 100 };
}
const pair = fn => [-1, 1].flatMap(fn);
const canopy = (bottom, z, depth) => Array.from({ length: 7 }, (_, i) =>
  block(bottom, bottom + 6, 10, depth, (i - 3) * 10, z, i % 2 ? "stone" : "rim"));
const crate = (x, z) => [block(4, 20, 16, 16, x, z, "wood"), block(4, 21, 4, 17, x, z, "roof")];

const designs = {
  "Engineering House": house(39,
    [-21, 0, 21].map(z => gable(39, 55, 74, 21, 0, z, "rim")),
    block(42, 77, 11, 11, -25, -21, "steel"), block(71, 75, 13, 13, -25, -21, "stone")),
  "Architecture Studio": house(31,
    wing(31, 58, 58, 38, -5, -8), block(58, 64, 75, 53, 5, 1, "stone"),
    pair(x => block(31, 58, 5, 5, x * 28, 22, "rim")), peak(64, 85, 18, 9, 0, "glass")),
  "Quality Lab": house(35,
    [-22, 0, 22].flatMap((x, i) => [disc(35, 54 + i * 13, 9, x, 0, "glass"),
      disc(54 + i * 13, 60 + i * 13, 11, x, 0, "stone"), disc(60 + i * 13, 61 + i * 13, 7, x)])),

  "Product Studio": house(31,
    wing(31, 55, 52, 53, -10, -3), wing(55, 80, 33, 41, -19, -9),
    block(80, 86, 33, 41, -19, -9, "rim"), block(55, 60, 12, 39, 8, 0, "garden"),
    block(31, 35, 12, 51, 27, 0, "garden")),
  "Design Studio": house(35,
    pair(x => peak(35, 61, 20, 18 * x, -10 * x, "glass")), peak(35, 76, 13, -20, -17, "rim")),
  "Research Lab": house(34,
    disc(34, 44, 29, 0, 0, "steel"), dome(44, 72, 28),
    block(44, 76, 8, 46, 0, 0, "stone"), block(55, 67, 12, 23, 0, 26, "rim")),

  "Sales Office": house(40, canopy(27, 37, 14),
    [-20, 0, 20].map((x, i) => block(40, 52 + i * 14, 14, 36, x, -4, "rim"))),
  "Account Management Office": house(29,
    [-20, 0, 20].flatMap((z, i) => wing(29, 86 - i * 15, 57, 14, i * 7 - 7, z, 2))),
  "Partnerships Office": house(28,
    pair(x => wing(28, 86, 18, 48, x * 26, 0, 2)), block(58, 71, 36, 21, 0, 0, "rim")),

  "Customer Success Center": house(33,
    disc(33, 51, 31, 0, 0, "glass"), disc(51, 59, 35, 0, 0, "rim", 22), dome(51, 63, 16, 0, 0, "stone")),
  "Support Center": house(32,
    pair(x => [block(32, 57, 15, 31, x * 24, 0, "rim"), block(57, 76, 6, 12, x * 28, 0, "steel")]),
    block(76, 83, 62, 12, 0, 0, "steel"), stroke(37, 43, 25, 13, 0, 26, 6, "steel"), disc(36, 44, 7, 0, 26)),
  "Field Engineering Garage": house(39,
    pair(x => [gable(39, 54, 78, 33, 0, x * 16.5, "steel"), block(4, 32, 28, 3, x * 17, 32, "roof"),
      [11, 18, 25].map(y => block(y, y + 3, 26, 2, x * 17, 34, "stone"))]),
    block(32, 37, 73, 12, 0, 37, "rim")),

  "Platform Engineering House": house(30,
    [30, 48, 66].flatMap(y => [block(y, y + 12, 51, 43, 0, 0, "glass"), block(y + 12, y + 18, 74, 61, 0, 0, "rim")])),
  "Reliability Center": house(33,
    peak(33, 79, 21, 0, 0, "steel"), block(63, 99, 5, 5, 0, 0, "stone"),
    block(72, 75, 43, 4, 0, 0, "steel"), block(72, 75, 4, 43, 0, 0, "steel"),
    disc(71, 76, 27, 0, 0, "rim", 20), disc(95, 101, 7)),
  "Release Office": house(30,
    disc(30, 40, 28), disc(40, 77, 13, 0, 0, "stone"), peak(77, 99, 13),
    pair(x => block(40, 54, 9, 9, x * 16, 0, "rim")), block(30, 83, 8, 8, -25, -19, "steel")),

  "Security Office": house(42,
    pair(x => pair(z => [block(42, 65, 18, 18, x * 26, z * 21, "steel"),
      block(65, 72, 21, 21, x * 26, z * 21, "rim")])), block(42, 49, 52, 41, 0, 0, "roof")),
  "Compliance Office": house(44,
    block(44, 50, 56, 55, 0, 0, "stone"), block(50, 56, 27, 10, 0, -24, "steel"),
    stroke(50, 58, -19, 2, 5, 16, 8), stroke(50, 58, 2, 18, 8, -17, 8)),
  "Legal Chambers": house(45,
    [-30, -10, 10, 30].map(x => block(4, 45, 7, 8, x, 37, "stone")),
    block(45, 51, 84, 80, 0, 3, "stone"), gable(51, 73, 84, 80, 0, 3, "rim")),
  "Audit Office": house(38, wing(38, 53, 64, 54),
    disc(53, 62, 21, -8, -7, "rim", 13), stroke(53, 62, 8, 2, 31, 15, 10, "steel")),

  "Finance Office": house(37,
    pair(x => Array.from({ length: x < 0 ? 5 : 3 }, (_, i) =>
      disc(37 + i * 8, 45 + i * 8, i % 2 ? 14 : 17, x * 18, 0, i % 2 ? "steel" : "rim")))),
  "People Operations": house(32, block(32, 36, 68, 57, 0, 0, "stone"),
    pair(x => [block(36, 51, 6, 6, x * 16, -6, "wood"), peak(50, 80 + x * 6, 15, x * 16, -6, "garden")]),
    block(36, 42, 38, 9, 0, 18, "wood")),
  "Recruiting Office": house(33,
    pair(x => block(33, 72, 12, 29, x * 25, 0, "stone")), gable(72, 90, 72, 41, 0, 0, "rim")),
  Procurement: house(32, block(32, 79, 9, 9, -26, -12, "steel"),
    block(79, 85, 72, 10, 0, -12, "rim"), block(58, 79, 3, 3, 19, -12, "steel"),
    block(39, 58, 19, 19, 19, -12, "wood"), crate(-22, 39), crate(-4, 39)),

  "Executive Office": house(30, wing(30, 76, 49, 45, 0, 0, 2), wing(76, 96, 31, 31), peak(96, 119, 17)),
  "Business Unit Headquarters": house(30, wing(30, 87, 56, 54, 0, 0, 3),
    disc(87, 91, 27, 0, 0, "rim", 23), pair(x => block(87, 90, 6, 28, 9 * x, 0, "stone")),
    block(87, 90, 13, 6, 0, 0, "stone")),
  "Management Office": house(31, wing(31, 61, 52, 52, -8, -4),
    block(61, 99, 4, 4, -21, -11, "steel"), block(80, 98, 36, 4, -1, -11, "rim")),

  "Customer Headquarters": house(30,
    [30, 52, 74].flatMap((y, i) => [disc(y, y + 17, 30 - 4 * i, 0, 0, "glass"),
      disc(y + 17, y + 22, 33 - 4 * i, 0, 0, "stone")]), disc(96, 101, 17)),
  "Partner Office": house(29,
    pair(x => [wing(29, 56 + x * 7, 28, 46, x * 17, -x * 7), peak(56 + x * 7, 75 + x * 7, 16, x * 17, -x * 7)])),
  "Vendor Office": house(36, canopy(36, 5, 76),
    pair(x => block(4, 36, 5, 5, x * 32, 39, "steel")), crate(2, 39), crate(20, 39)),
};

export const houseDesign = type => Object.hasOwn(designs, type) ? designs[type] : null;
