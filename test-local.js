const fs = require('fs');
const path = require('path');

// Load .env file automatically
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

const webhookHandler = require('./api/webhook.js');

const query = process.argv[2] || 'Hanif';

console.log(`\n🔍 Testing Webhook locally with text: "${query}"...`);
console.log(`- TELEGRAM_BOT_TOKEN: ${process.env.TELEGRAM_BOT_TOKEN ? 'Loaded ✅' : 'Missing ❌'}`);
console.log(`- SUPABASE_URL: ${process.env.SUPABASE_URL ? 'Loaded ✅' : 'Missing ❌'}\n`);

const mockReq = {
  method: 'POST',
  headers: {
    'x-telegram-bot-api-secret-token': process.env.TELEGRAM_SECRET_TOKEN || ''
  },
  body: {
    message: {
      chat: { id: 123456789 },
      text: query
    }
  }
};

const mockRes = {
  status(code) {
    this.statusCode = code;
    return this;
  },
  send(data) {
    this.responseData = data;
    return this;
  },
  json(data) {
    this.responseData = data;
    return this;
  }
};

async function run() {
  await webhookHandler(mockReq, mockRes);
  console.log(`HTTP Status: ${mockRes.statusCode}`);
  console.log(`Handler Response:`, JSON.stringify(mockRes.responseData, null, 2));
}

run();
