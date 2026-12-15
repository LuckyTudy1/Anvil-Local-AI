/**
 * Grid movement for a top-down game. The map is an array of strings; '#' is a
 * wall and '.' is floor. The player is at (x, y), x being the column.
 */
const STEPS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** The state after moving one cell in a direction. */
export function move(state, direction) {
  const [dx, dy] = STEPS[direction];
  return { ...state, x: state.x + dx, y: state.y + dy };
}
