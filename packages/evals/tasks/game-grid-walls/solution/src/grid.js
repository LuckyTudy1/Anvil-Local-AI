/**
 * Grid movement for a top-down game. The map is an array of strings; '#' is a
 * wall and '.' is floor. The player is at (x, y), x being the column.
 */
const STEPS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** The state after moving one cell in a direction. */
export function move(state, direction) {
  const step = STEPS[direction];
  if (!step) return state;
  const x = state.x + step[0];
  const y = state.y + step[1];
  const row = state.map[y];
  if (row === undefined || x < 0 || x >= row.length || row[x] === '#') return state;
  return { ...state, x, y };
}
