export function formatDate(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function formatUser(user) {
  return `${user.name} (joined ${formatDate(user.joined)})`;
}

export function formatOrder(order) {
  return `Order #${order.id} placed ${formatDate(order.placed)}: ${order.total.toFixed(2)} EUR`;
}
