export const store = "https://us.store.bambulab.com";

// US pla-basic-filament offers (1 kg, Dec 2026) by color code. Some IDs exceed Number.MAX_SAFE_INTEGER.
export const offers = {
  "10100": ["41078274687112", "Spool"], "10101": ["41078274654344", "Spool"], "10102": ["40475106803848", "Refill"],
  "10103": ["41211562819720", "Spool"], "10104": ["42844628975752", "Refill"], "10105": ["42844629008520", "Refill"],
  "10200": ["41078274621576", "Spool"], "10201": ["40475106771080", "Refill"], "10202": ["41884192211080", "Refill"],
  "10203": ["40475106902152", "Refill"], "10204": ["565815336288092173", "Spool"], "10205": ["43045591679112", "Refill"],
  "10300": ["40475106672776", "Refill"], "10301": ["565815336288092167", "Spool"], "10400": ["40475106836616", "Refill"],
  "10401": ["41884191195272", "Refill"], "10402": ["565815336288092161", "Spool"], "10501": ["41135419228296", "Spool"],
  "10502": ["43257238290568", "Spool"], "10503": ["43045598167176", "Refill"], "10601": ["41142110093448", "Spool"],
  "10602": ["40475106869384", "Refill"], "10603": ["43257238749320", "Spool"], "10604": ["43045599215752", "Refill"],
  "10605": ["43045596921992", "Refill"], "10700": ["41884191752328", "Refill"], "10701": ["565815336288092179", "Spool"],
  "10800": ["40475106967688", "Refill"], "10801": ["41884190703752", "Refill"], "10802": ["565815336288092185", "Spool"],
};

export const productUrl = code => `${store}/products/pla-basic-filament?id=${offers[code][0]}`;

// The US store has no multi-item cart link, so a short link expands to one product page per reel.
export function shoppingList(hash) {
  const codes = hash.slice(1).split(",");
  if (new Set(codes).size !== codes.length || !codes.every(code => Object.hasOwn(offers, code))) return null;
  return codes.map(code => ({ code, pack: offers[code][1], url: productUrl(code) }));
}
