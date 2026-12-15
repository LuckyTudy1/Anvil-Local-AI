import http from 'node:http';

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body;
}

/** The API server. Call .listen(port) on the result. */
export function createServer() {
  const items = [];
  return http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/items') return send(res, 200, items);
    if (req.method === 'POST' && req.url === '/items') {
      let data;
      try {
        data = JSON.parse(await readBody(req));
      } catch {
        return send(res, 400, { error: 'body is not valid JSON' });
      }
      if (typeof data?.name !== 'string' || data.name === '') {
        return send(res, 400, { error: 'name must be a non-empty string' });
      }
      const item = { id: items.length + 1, name: data.name };
      items.push(item);
      return send(res, 201, item);
    }
    send(res, 404, { error: 'not found' });
  });
}
