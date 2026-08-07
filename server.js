/**
 * Local HTTP Development Server for Telegram Project Schedule Bot
 * Runs at http://localhost:3000/
 */

const http = require('http');
const webhookHandler = require('./api/webhook');
const schedulesHandler = require('./api/schedules');
const cronHandler = require('./api/cron');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);

  if (pathname === '/api/schedules') {
    return schedulesHandler(req, res);
  }

  if (pathname === '/api/cron') {
    return cronHandler(req, res);
  }

  if (pathname === '/api/webhook') {
    return webhookHandler(req, res);
  }

  if (pathname === '/app') {
    const appPath = path.join(__dirname, 'public', 'app.html');
    if (fs.existsSync(appPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(appPath).pipe(res);
    }
  }

  if (pathname === '/') {
    const indexPath = path.join(__dirname, 'public', 'index.html');
    if (fs.existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(indexPath).pipe(res);
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('404 Not Found');
});

server.listen(PORT, () => {
  console.log(`🚀 Local dev server running at http://localhost:${PORT}/`);
  console.log(`📱 Mini App UI at http://localhost:${PORT}/app`);
  console.log(`⚡ API Endpoint at http://localhost:${PORT}/api/schedules`);
});
