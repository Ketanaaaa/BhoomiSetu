/**
 * Tiny dependency-free router. Routes are matched in the order they were
 * registered (important: e.g. /api/proposals/export must be registered
 * before /api/proposals/:id).
 *
 *   router.get('/api/proposals/:id', requireAuth, controller.getOne);
 *   router.patch('/api/objections/:id(\\d+)', ...handlers);
 *
 * Every handler is `async (req, res) => {}`. Matched path params land on
 * `req.params`. A handler chain stops as soon as a response has been sent;
 * middleware reject a request by throwing an HttpError.
 */
class Router {
  constructor() { this.routes = []; }

  add(method, pattern, ...handlers) {
    const keys = [];
    const source = pattern.replace(/:([A-Za-z_]\w*)(\(([^)]+)\))?/g, (_, name, _g, custom) => {
      keys.push(name);
      return `(${custom || '[^/]+'})`;
    });
    this.routes.push({ method, regex: new RegExp(`^${source}$`), keys, handlers });
    return this;
  }
  get(p, ...h) { return this.add('GET', p, ...h); }
  post(p, ...h) { return this.add('POST', p, ...h); }
  patch(p, ...h) { return this.add('PATCH', p, ...h); }

  /** Returns true if a route matched (and ran), false otherwise. */
  async handle(req, res, url) {
    for (const route of this.routes) {
      if (route.method !== req.method) continue;
      const m = route.regex.exec(url);
      if (!m) continue;
      req.params = {};
      route.keys.forEach((k, i) => { req.params[k] = m[i + 1]; });
      for (const handler of route.handlers) {
        await handler(req, res);
        if (res.headersSent || res.writableEnded) break;
      }
      return true;
    }
    return false;
  }
}

module.exports = { Router };
