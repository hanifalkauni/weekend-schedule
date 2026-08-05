const http = require('http');
const fs = require('fs');
const path = require('path');
const webhookHandler = require('./api/webhook.js');

// Load .env file automatically
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', async () => {
    try {
      req.body = body ? JSON.parse(body) : {};
    } catch (e) {
      req.body = body;
    }

    // Attach Vercel response helper methods
    res.status = function (code) {
      res.statusCode = code;
      return res;
    };
    res.send = function (data) {
      if (typeof data === 'object') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
      } else {
        res.end(String(data));
      }
      return res;
    };
    res.json = function (data) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
      return res;
    };

    console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.url}`);

    await webhookHandler(req, res);
  });
});

server.listen(PORT, () => {
  console.log(`\n🚀 Local Webhook Server running at http://localhost:${PORT}/api/webhook`);
  console.log(`- TELEGRAM_BOT_TOKEN: ${process.env.TELEGRAM_BOT_TOKEN ? 'Loaded ✅' : 'Missing ❌'}`);
  console.log(`- SUPABASE_URL: ${process.env.SUPABASE_URL ? 'Loaded ✅' : 'Missing ❌'}\n`);
  console.log(`Tekan Ctrl+C untuk menghentikan server.\n`);
});
