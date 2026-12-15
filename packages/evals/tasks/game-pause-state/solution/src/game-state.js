/**
 * Game screens as a state machine. transition() returns the next state for
 * an event; events that make no sense in a state leave it unchanged.
 */
const TRANSITIONS = {
  menu: { start: 'playing' },
  playing: { die: 'gameover', pause: 'paused' },
  paused: { resume: 'playing', quit: 'menu' },
  gameover: { restart: 'playing', menu: 'menu' },
};

export function transition(state, event) {
  return TRANSITIONS[state]?.[event] ?? state;
}
