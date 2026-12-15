import http from 'node:http';

const users = [
  { id: 1, name: 'Ada' },
  { id: 2, name: 'Linus' },
];

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** The API server. Call .listen(port) on the result. */
export function createServer() {
  return http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/users') return send(res, 200, users);
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok' });
    send(res, 404, { error: 'not found' });
  });
}
