const http = require('node:http');
http.createServer((req, res) => {
  if (req.url === '/redirect') {
    res.writeHead(302, { Location: '/ok' });
    return res.end('redirect');
  }
  if (req.url === '/items') {
    res.writeHead(200, { 'Content-Type': 'application/problem+json; charset=utf-8' });
    return res.end(JSON.stringify({ title: 'Example', status: 200 }));
  }
  res.end('ok');
}).listen(18761, '127.0.0.1', () => console.log('Listening at http://127.0.0.1:18761'));
