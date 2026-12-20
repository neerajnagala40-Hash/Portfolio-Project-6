// A binary min-heap (priority queue) over an array: the smallest item is at
// index 0; push and pop cost O(log n). Used by Dijkstra, the day scheduler and
// settle-up (as a max-heap, by flipping the comparator). From Project 5.
export default class MinHeap {
  constructor(compare) {
    // compare(a, b) < 0 means a is smaller (closer to the top).
    this.compare = compare;
    this.items = [];
  }

  get size() {
    return this.items.length;
  }

  peek() {
    return this.items[0];
  }

  push(item) {
    this.items.push(item);
    this.siftUp(this.items.length - 1);
  }

  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  // Swap the root for a new item in one O(log n) step (used when a better
  // candidate replaces the weakest of the current top k).
  replaceTop(item) {
    const top = this.items[0];
    this.items[0] = item;
    this.siftDown(0);
    return top;
  }

  siftUp(index) {
    let child = index;
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2);
      if (this.compare(this.items[child], this.items[parent]) >= 0) break;
      [this.items[child], this.items[parent]] = [this.items[parent], this.items[child]];
      child = parent;
    }
  }

  siftDown(index) {
    let parent = index;
    const length = this.items.length;
    for (;;) {
      const left = 2 * parent + 1;
      const right = left + 1;
      let smallest = parent;
      if (left < length && this.compare(this.items[left], this.items[smallest]) < 0) smallest = left;
      if (right < length && this.compare(this.items[right], this.items[smallest]) < 0) smallest = right;
      if (smallest === parent) break;
      [this.items[parent], this.items[smallest]] = [this.items[smallest], this.items[parent]];
      parent = smallest;
    }
  }
}
