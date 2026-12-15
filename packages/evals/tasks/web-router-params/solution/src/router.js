/** A tiny URL router. */
export class Router {
  constructor() {
    this.routes = [];
  }

  /** Register a handler for a path such as "/users". */
  add(path, handler) {
    this.routes.push({ path, handler });
    return this;
  }

  /** Find the handler for a URL; null when nothing matches. */
  match(url) {
    const parts = url.split('?')[0].split('/');
    for (const route of this.routes) {
      const pattern = route.path.split('/');
      if (pattern.length !== parts.length) continue;
      const params = {};
      let ok = true;
      for (let i = 0; i < pattern.length; i++) {
        if (pattern[i].startsWith(':')) {
          if (parts[i] === '') ok = false;
          else params[pattern[i].slice(1)] = parts[i];
        } else if (pattern[i] !== parts[i]) ok = false;
        if (!ok) break;
      }
      if (ok) return { handler: route.handler, params };
    }
    return null;
  }
}
