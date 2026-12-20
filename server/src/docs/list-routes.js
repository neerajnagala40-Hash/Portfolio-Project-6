// Lists the routes registered on the API as "METHOD /path" in OpenAPI style
// (":id" → "{id}"), so a test can compare them with the Swagger spec.
// Express 5 doesn't expose a mounted router's prefix, so routes/index.js
// records its mounts (router.mounts) for this.
function routesOf(router, prefix) {
  const routes = [];
  for (const layer of router.stack) {
    if (!layer.route) continue;
    const path = (prefix + layer.route.path).replace(/\/$/, '') || '/';
    for (const method of Object.keys(layer.route.methods)) {
      if (method === '_all') continue;
      routes.push(`${method.toUpperCase()} ${path.replace(/:(\w+)/g, '{$1}')}`);
    }
  }
  return routes;
}

export function listRoutes(router, prefix = '') {
  const routes = routesOf(router, prefix);
  for (const mount of router.mounts || []) routes.push(...listRoutes(mount.router, prefix + mount.prefix));
  return routes.sort();
}

export function listSpecRoutes(spec) {
  const routes = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of Object.keys(item)) {
      if (['get', 'post', 'put', 'patch', 'delete'].includes(method)) routes.push(`${method.toUpperCase()} ${path}`);
    }
  }
  return routes.sort();
}
