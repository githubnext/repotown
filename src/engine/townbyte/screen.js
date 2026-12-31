export const WIDTH = 160, HEIGHT = 120;
const STRIDE = WIDTH / 2;

// Five columns per character, least significant bit at the top.
const GLYPHS = {
  0: [62, 81, 73, 69, 62], 1: [0, 66, 127, 64, 0], 2: [66, 97, 81, 73, 70],
  3: [33, 65, 69, 75, 49], 4: [24, 20, 18, 127, 16], 5: [39, 69, 69, 69, 57],
  6: [60, 74, 73, 73, 48], 7: [1, 113, 9, 5, 3], 8: [54, 73, 73, 73, 54],
  9: [6, 73, 73, 41, 30], "-": [8, 8, 8, 8, 8], ".": [0, 96, 96, 0, 0],
  "+": [8, 8, 62, 8, 8], e: [56, 84, 84, 84, 24],
  N: [127, 2, 4, 8, 127], a: [32, 84, 84, 84, 120], I: [0, 65, 127, 65, 0],
  n: [124, 8, 4, 4, 120], f: [8, 126, 9, 1, 2], i: [0, 68, 125, 64, 0],
  t: [4, 63, 68, 64, 32], y: [12, 80, 80, 80, 60],
};

export function createScreen() {
  const back = new Uint8Array(STRIDE * HEIGHT).fill(255), front = back.slice();
  function pixel(x, y, color) {
    const i = y * STRIDE + (x >> 1);
    back[i] = x & 1 ? (back[i] & 240) | color : (back[i] & 15) | (color << 4);
  }
  function rect(x, y, w, h, color) {
    const left = Math.max(0, x), right = Math.min(WIDTH, x + w), bottom = Math.min(HEIGHT, y + h);
    if (!color || left >= right) return;
    for (let row = Math.max(0, y); row < bottom; row++) {
      if (left & 1) pixel(left, row, color);
      back.fill(color * 17, row * STRIDE + ((left + 1) >> 1), row * STRIDE + (right >> 1));
      if (right & 1) pixel(right - 1, row, color);
    }
  }
  function number(value, x, y, color) {
    if (!color) return;
    for (const digit of String(value)) {
      for (let i = 0; i < 5; i++) {
        if (x + i < 0 || x + i >= WIDTH) continue;
        for (let j = 0; j < 7; j++) {
          if (y + j >= 0 && y + j < HEIGHT && (GLYPHS[digit][i] & (1 << j))) pixel(x + i, y + j, color);
        }
      }
      x += 6;
    }
  }
  return { front, back, clear: color => back.fill(color * 17), rect, number, flip: () => front.set(back) };
}
