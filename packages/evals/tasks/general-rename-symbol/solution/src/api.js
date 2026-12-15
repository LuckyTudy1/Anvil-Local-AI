import { getUser } from './users.js';

export function handleGetUser(id) {
  const user = getUser(Number(id));
  if (!user) return { status: 404, body: { error: 'not found' } };
  return { status: 200, body: user };
}
