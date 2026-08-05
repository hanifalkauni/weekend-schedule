/**
 * Telegram Project Schedule Bot - Vercel Serverless Webhook Handler
 *
 * Spec: CONTEXT.md
 */

// --- Helper Functions ---

/**
 * Helper to call Upstash Redis / Vercel KV REST API using native fetch.
 * @param {string} command 
 * @param {...any} args 
 */
async function redisCommand(command, ...args) {
  const url = process.env.STORAGE_REST_API_URL ||
              process.env.UPSTASH_REDIS_REST_URL ||
              process.env.KV_REST_API_URL;

  const token = process.env.STORAGE_REST_API_TOKEN ||
                process.env.UPSTASH_REDIS_REST_TOKEN ||
                process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    console.error('KV / Upstash Redis environment variables are missing.');
    return null;
  }

  const endpoint = url.endsWith('/') ? url : `${url}/`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([command, ...args])
  });

  if (!response.ok) {
    const err = await response.text();
    console.error(`Upstash Redis Error [${response.status}]:`, err);
    return null;
  }

  const data = await response.json();
  return data.result;
}

/**
 * Calculates Monday of the current week (UTC).
 * @param {Date} [d=new Date()]
 * @returns {Date}
 */
function getMondayOfCurrentWeek(d = new Date()) {
  const date = new Date(d);
  const day = date.getUTCDay(); // 0: Sun, 1: Mon, ..., 6: Sat
  const diff = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return date;
}

/**
 * Calculates Sunday 4 weeks ahead from the current week's Monday (UTC).
 * @param {Date} mondayDate
 * @returns {Date}
 */
function getSundayFourWeeksAhead(mondayDate) {
  const date = new Date(mondayDate);
  // Current week Sunday is +6 days. 4 weeks ahead is + (4 * 7 = 28) days.
  // Total offset from Monday = 34 days.
  date.setUTCDate(date.getUTCDate() + 34);
  return date;
}

/**
 * Formats a Date object to YYYY-MM-DD ISO date string.
 * @param {Date} date
 * @returns {string}
 */
function formatDateISO(date) {
  return date.toISOString().split('T')[0];
}

/**
 * Formats a YYYY-MM-DD date string into Indonesian formatted date:
 * {Hari}, {DD} {Nama_Bulan} {YYYY} (e.g. "Senin, 13 Juli 2026")
 * Uses strict UTC date parsing as per CONTEXT.md specs.
 * @param {string} dateStr
 * @returns {string}
 */
function formatDateID(dateStr) {
  if (!dateStr) return '';
  const fullIso = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00Z`;
  const date = new Date(fullIso);

  if (isNaN(date.getTime())) return dateStr;

  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const dayName = days[date.getUTCDay()];
  const dayNum = date.getUTCDate();
  const monthName = months[date.getUTCMonth()];
  const year = date.getUTCFullYear();

  return `${dayName}, ${dayNum} ${monthName} ${year}`;
}

/**
 * Helper to parse request body from stream or existing req.body in Vercel.
 * @param {import('http').IncomingMessage} req 
 * @returns {Promise<Object>}
 */
async function getRequestBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch (e) {
        return {};
      }
    }
    return req.body;
  }

  return new Promise((resolve) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        console.error('Failed to parse body JSON:', e, data);
        resolve({});
      }
    });
    req.on('error', err => {
      console.error('Error reading request stream:', err);
      resolve({});
    });
  });
}

/**
 * Sends a message to Telegram Chat via Bot API.
 * @param {number|string} chatId
 * @param {string} text
 */
async function sendTelegramMessage(chatId, text) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN environment variable is missing.');
    return;
  }

  console.log(`Sending Telegram message to chat ${chatId}: "${text.substring(0, 50)}..."`);
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: text
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error(`Telegram API Error [${response.status}]:`, errText);
  } else {
    console.log(`Telegram message successfully sent to ${chatId}`);
  }
}

/**
 * Queries Supabase REST API for schedule records matching user query within the date window.
 * Supports exact match when userQuery is enclosed in single or double quotes (e.g. 'fernando').
 * @param {string} userQuery
 * @returns {Promise<Array>}
 */
async function fetchSchedules(userQuery) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseApiKey = process.env.SUPABASE_API_KEY;
  const supabaseAuth = process.env.SUPABASE_AUTHORIZATION_KEY || (supabaseApiKey ? `Bearer ${supabaseApiKey}` : '');

  if (!supabaseUrl || !supabaseApiKey) {
    throw new Error('Supabase environment variables (SUPABASE_URL, SUPABASE_API_KEY) are missing.');
  }

  const isExactMatch = userQuery.length >= 2 && (
    (userQuery.startsWith("'") && userQuery.endsWith("'")) ||
    (userQuery.startsWith('"') && userQuery.endsWith('"'))
  );

  const cleanQuery = isExactMatch ? userQuery.slice(1, -1).trim() : userQuery.trim();
  const ilikePattern = isExactMatch ? cleanQuery : `*${cleanQuery}*`;

  const monday = getMondayOfCurrentWeek();
  const sundayFourWeeks = getSundayFourWeeksAhead(monday);

  const startDate = formatDateISO(monday);
  const endDate = formatDateISO(sundayFourWeeks);

  const selectParam = encodeURIComponent('date,employee_nik,project_name,employees!inner(name)');
  const ilikeParam = encodeURIComponent(ilikePattern);

  const queryUrl = `${supabaseUrl}/rest/v1/schedules?select=${selectParam}&date=gte.${startDate}&date=lte.${endDate}&employees.name=ilike.${ilikeParam}&order=date.asc`;

  console.log(`Fetching Supabase schedules (exactMatch=${isExactMatch}) with URL: ${queryUrl}`);

  const response = await fetch(queryUrl, {
    method: 'GET',
    headers: {
      'apikey': supabaseApiKey,
      'Authorization': supabaseAuth,
      'Content-Type': 'application/json'
    }
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Supabase REST API Error [${response.status}]: ${errorBody}`);
  }

  return await response.json();
}

/**
 * Formats schedule list into Telegram response text.
 * Groups multiple projects on the same date for the same employee into a single row.
 * @param {string} userQuery
 * @param {Array} schedules
 * @returns {string}
 */
function formatScheduleList(userQuery, schedules) {
  if (!schedules || schedules.length === 0) {
    return `Sorry, no schedule found for '${userQuery}'.`;
  }

  // Group schedules by key: `${employeeName}___${date}`
  const groupedMap = new Map();

  for (const item of schedules) {
    const employeeName = Array.isArray(item.employees)
      ? item.employees[0]?.name
      : (item.employees?.name || 'Unknown');
    const date = item.date;
    const projectName = item.project_name ? item.project_name.trim() : 'N/A';

    const key = `${employeeName}___${date}`;

    if (!groupedMap.has(key)) {
      groupedMap.set(key, {
        employeeName,
        date,
        projects: []
      });
    }

    const group = groupedMap.get(key);
    if (!group.projects.includes(projectName)) {
      group.projects.push(projectName);
    }
  }

  const lines = Array.from(groupedMap.values()).map(group => {
    const projectsStr = group.projects.join(', ');
    const formattedDate = formatDateID(group.date);
    return `${group.employeeName} - ${projectsStr} | ${formattedDate}`;
  });

  return `Schedule Found For ${userQuery}:\n${lines.join('\n')}`;
}

// --- Main Handler ---

async function handler(req, res) {
  // Ensure res helper methods exist for raw Node.js http.ServerResponse in Vercel
  if (typeof res.status !== 'function') {
    res.status = function (code) {
      this.statusCode = code;
      return this;
    };
  }
  if (typeof res.json !== 'function') {
    res.json = function (data) {
      this.setHeader('Content-Type', 'application/json');
      this.end(JSON.stringify(data));
      return this;
    };
  }
  if (typeof res.send !== 'function') {
    res.send = function (data) {
      if (typeof data === 'object') {
        this.setHeader('Content-Type', 'application/json');
        this.end(JSON.stringify(data));
      } else {
        this.setHeader('Content-Type', 'text/plain; charset=utf-8');
        this.end(String(data));
      }
      return this;
    };
  }

  try {
    // Basic health check for GET requests
    if (req.method === 'GET') {
      return res.status(200).send('Telegram Schedule Bot Webhook is active.');
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    // Read and parse request body from stream if necessary
    const update = await getRequestBody(req);
    console.log('Incoming Telegram Update:', JSON.stringify(update));

    const message = update?.message || update?.edited_message;

    if (!message || !message.chat || !message.chat.id) {
      console.log('No valid chat message found in update payload.');
      return res.status(200).json({ ok: true, message: 'No valid message received' });
    }

    const chatId = message.chat.id;
    const text = message.text ? message.text.trim() : '';

    if (!text) {
      return res.status(200).json({ ok: true, message: 'Empty message text' });
    }

    // Case 1: Command (e.g. /start, /remind, /help)
    if (text.startsWith('/')) {
      const lowerText = text.toLowerCase();

      // Handle /remind commands
      if (lowerText.startsWith('/remind') || lowerText.startsWith('/reminder')) {
        const parts = text.split(' ').slice(1).join(' ').trim();

        if (!parts || parts.toLowerCase() === 'status' || parts.toLowerCase() === 'my') {
          // Check active reminder status
          const rawData = await redisCommand('GET', `reminder:${chatId}`);
          if (rawData) {
            const reminder = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
            await sendTelegramMessage(chatId, `⏰ Active Reminder: You are currently receiving daily schedule reminders for '${reminder.name}' every morning at 08:00 WIB.`);
          } else {
            await sendTelegramMessage(chatId, `❌ You have no active reminders.\n\nTo set a daily reminder, type:\n/remind YourName\nExample: /remind Hanif`);
          }
          return res.status(200).json({ ok: true });
        }

        if (parts.toLowerCase() === 'off' || parts.toLowerCase() === 'stop' || parts.toLowerCase() === 'delete') {
          // Remove active reminder
          await redisCommand('DEL', `reminder:${chatId}`);
          await redisCommand('SREM', 'reminders_list', String(chatId));
          await sendTelegramMessage(chatId, `🛑 Your daily schedule reminder has been turned off.`);
          return res.status(200).json({ ok: true });
        }

        // Set reminder for specified name
        const nameToRemind = parts;
        const reminderPayload = JSON.stringify({
          chatId: String(chatId),
          name: nameToRemind,
          createdAt: new Date().toISOString()
        });

        await redisCommand('SET', `reminder:${chatId}`, reminderPayload);
        await redisCommand('SADD', 'reminders_list', String(chatId));

        await sendTelegramMessage(
          chatId,
          `✅ Reminder set successfully!\n\nYou will automatically receive daily schedule updates for '${nameToRemind}' every morning at 08:00 WIB.\n\nCommands:\n- /remind status (Check status)\n- /remind off (Turn off reminder)`
        );
        return res.status(200).json({ ok: true });
      }

      // Default slash command help
      const commandResponse = "Please type your name directly without any slashes to search for your schedule. Example: Hanif\n\nOr set a daily reminder:\n/remind YourName (Example: /remind Hanif)";
      await sendTelegramMessage(chatId, commandResponse);
      return res.status(200).json({ ok: true });
    }

    // Case 2: Name Query
    try {
      const schedules = await fetchSchedules(text);
      const replyMessage = formatScheduleList(text, schedules);
      await sendTelegramMessage(chatId, replyMessage);
    } catch (queryError) {
      console.error('Error fetching schedules:', queryError);
      await sendTelegramMessage(chatId, `Sorry, an error occurred while searching schedule for '${text}'.`);
    }

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Unhandled webhook error:', error);
    // Always return HTTP 200 to Telegram to prevent retries
    return res.status(200).json({ ok: false, error: error.message });
  }
}

module.exports = handler;
module.exports.default = handler;
