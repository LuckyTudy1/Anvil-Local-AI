const USERS = [
  { id: 1, name: 'Ada' },
  { id: 2, name: 'Linus' },
];

/** Look up a user by id; undefined if there is none. */
export function getUsr(id) {
  return USERS.find((u) => u.id === id);
}
