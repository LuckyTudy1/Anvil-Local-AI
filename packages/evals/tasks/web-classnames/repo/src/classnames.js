/** Join CSS class names, skipping empty ones. */
export function cx(...args) {
  return args.filter((arg) => typeof arg === 'string' && arg !== '').join(' ');
}
