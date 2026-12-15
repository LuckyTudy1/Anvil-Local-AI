/**
 * Axis-aligned bounding boxes: { x, y, w, h } with (x, y) the top-left corner.
 * Two boxes overlap when they share some area; touching edges do not count.
 */
export function overlaps(a, b) {
  return a.x <= b.x + b.h && b.x <= a.x + a.w && a.y <= b.y + b.w && b.y <= a.y + a.h;
}

/** Every pair of indexes [i, j] (i < j) of boxes that overlap. */
export function collisions(boxes) {
  const pairs = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (overlaps(boxes[i], boxes[j])) pairs.push([i, j]);
    }
  }
  return pairs;
}
