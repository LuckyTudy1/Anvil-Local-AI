import { getUsr } from './users.js';

export function greeting(id) {
  const user = getUsr(id);
  return user ? `Hello, ${user.name}!` : 'Hello, stranger!';
}
