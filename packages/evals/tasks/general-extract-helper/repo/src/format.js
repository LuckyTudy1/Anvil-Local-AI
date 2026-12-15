export function formatUser(user) {
  const d = new Date(user.joined);
  const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  return `${user.name} (joined ${date})`;
}

export function formatOrder(order) {
  const d = new Date(order.placed);
  const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  return `Order #${order.id} placed ${date}: ${order.total.toFixed(2)} EUR`;
}
