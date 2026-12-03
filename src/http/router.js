export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, path, handler) {
    this.routes.push({
      method: method.toUpperCase(),
      path,
      handler,
    });
  }

  get(path, handler) {
    this.add("GET", path, handler);
  }

  post(path, handler) {
    this.add("POST", path, handler);
  }

  match(method, pathname) {
    const requestMethod = method.toUpperCase();

    for (const route of this.routes) {
      if (route.method !== requestMethod) {
        continue;
      }

      const routeParts = route.path.split("/").filter(Boolean);
      const pathParts = pathname.split("/").filter(Boolean);

      if (routeParts.length !== pathParts.length) {
        continue;
      }

      const params = {};
      let matched = true;

      for (let i = 0; i < routeParts.length; i += 1) {
        const routePart = routeParts[i];
        const pathPart = pathParts[i];

        if (routePart.startsWith(":")) {
          try {
            params[routePart.slice(1)] = decodeURIComponent(pathPart);
          } catch {
            matched = false;
            break;
          }
        } else if (routePart !== pathPart) {
          matched = false;
          break;
        }
      }

      if (matched) {
        return {
          handler: route.handler,
          params,
        };
      }
    }

    return null;
  }
}
