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
    const path = url.split('?')[0];
    const route = this.routes.find((r) => r.path === path);
    return route ? { handler: route.handler, params: {} } : null;
  }
}
