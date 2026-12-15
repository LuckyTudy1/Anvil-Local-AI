export const SLOTS = 10;
export const STACK = 99;

/** A player inventory with a fixed number of slots. */
export class Inventory {
  constructor() {
    /** @type {Array<{ item: string, count: number }>} */
    this.slots = [];
  }

  /**
   * Add `count` of an item. Returns how many did not fit.
   */
  add(item, count) {
    let left = count;
    for (const slot of this.slots) {
      if (left === 0) break;
      if (slot.item !== item || slot.count >= STACK) continue;
      const moved = Math.min(STACK - slot.count, left);
      slot.count += moved;
      left -= moved;
    }
    while (left > 0 && this.slots.length < SLOTS) {
      const moved = Math.min(STACK, left);
      this.slots.push({ item, count: moved });
      left -= moved;
    }
    return left;
  }

  /** Total number of an item across all slots. */
  total(item) {
    return this.slots.filter((s) => s.item === item).reduce((sum, s) => sum + s.count, 0);
  }
}
