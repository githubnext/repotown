import { fail } from "../util.js";

// A stable binary heap. The insertion sequence is also the causal event ID.
const earlier = (a, b) => a.at < b.at || a.at === b.at && a.id < b.id;

export function calendar(state) {
  const heap = state.queue;
  function schedule(type, delay, data, parent = null) {
    const at = state.now + delay;
    if (!Number.isSafeInteger(at) || delay < 0 || heap.length >= 100000) fail("Ecosystem calendar limit or invalid timestamp");
    const event = { ...data, type, at, id: ++state.serial, parent };
    let i = heap.length;
    while (i && earlier(event, heap[(i - 1) >> 1])) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = event;
    return event.id;
  }
  function advance(to, handle) {
    if (!Number.isSafeInteger(to) || to < state.now) fail("Ecosystem time cannot move backwards");
    let remaining = 500000;
    while (heap.length && heap[0].at <= to) {
      if (!remaining--) fail("Ecosystem event budget exhausted");
      const first = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1;
          if (child + 1 < heap.length && earlier(heap[child + 1], heap[child])) child++;
          if (!earlier(heap[child], last)) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = last;
      }
      state.now = first.at;
      handle(first);
    }
    state.now = to;
  }
  return { schedule, advance };
}
