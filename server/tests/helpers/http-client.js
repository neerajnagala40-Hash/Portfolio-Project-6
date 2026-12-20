// A tiny fetch wrapper for tests: JSON helpers for the API, and a cookie jar
// so tests keep the refresh cookie like a browser does.
export function createClient(baseUrl) {
  const cookies = new Map();

  function storeCookies(response) {
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(';');
      const index = pair.indexOf('=');
      cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
  }

  async function send(method, path, { json, form, body, headers = {}, token } = {}) {
    const finalHeaders = { ...headers };
    if (cookies.size > 0) {
      finalHeaders.cookie = [...cookies].map(function toPair([name, value]) { return `${name}=${value}`; }).join('; ');
    }
    if (token) finalHeaders.authorization = `Bearer ${token}`;
    let finalBody = body;
    if (json !== undefined) {
      finalHeaders['content-type'] = 'application/json';
      finalBody = JSON.stringify(json);
    } else if (form !== undefined) {
      finalHeaders['content-type'] = 'application/x-www-form-urlencoded';
      finalBody = new URLSearchParams(form).toString();
    }
    const response = await fetch(baseUrl + path, { method, headers: finalHeaders, body: finalBody, redirect: 'manual' });
    storeCookies(response);
    const type = response.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await response.json() : type.startsWith('text') ? await response.text() : Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, body: data };
  }

  return {
    cookies,
    get: function get(path, options) { return send('GET', path, options); },
    post: function post(path, options) { return send('POST', path, options); },
    patch: function patch(path, options) { return send('PATCH', path, options); },
    put: function put(path, options) { return send('PUT', path, options); },
    delete: function del(path, options) { return send('DELETE', path, options); }
  };
}
