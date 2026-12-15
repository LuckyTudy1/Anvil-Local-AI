import { getUser } from './users.js';

export function greeting(id) {
  const user = getUser(id);
  return user ? `Hello, ${user.name}!` : 'Hello, stranger!';
}
