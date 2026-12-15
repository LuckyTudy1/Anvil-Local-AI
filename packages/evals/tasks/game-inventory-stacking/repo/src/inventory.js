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
    if (this.slots.length >= SLOTS) return count;
    this.slots.push({ item, count });
    return 0;
  }

  /** Total number of an item across all slots. */
  total(item) {
    return this.slots.filter((s) => s.item === item).reduce((sum, s) => sum + s.count, 0);
  }
}
