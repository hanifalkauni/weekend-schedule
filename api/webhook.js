/**
 * Telegram Project Schedule Bot - Vercel Serverless Webhook Handler
 *
 * Spec: CONTEXT.md
 */

// --- Redis Helper ---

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

// --- Date Helpers ---

function getMondayOfCurrentWeek(d = new Date()) {
  const date = new Date(d);
  const day = date.getUTCDay(); // 0: Sun, 1: Mon, ..., 6: Sat
  const diff = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return date;
}

function getSundayFourWeeksAhead(mondayDate) {
  const date = new Date(mondayDate);
  date.setUTCDate(date.getUTCDate() + 34);
  return date;
}

function formatDateISO(date) {
  return date.toISOString().split('T')[0];
}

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

function formatScheduleList(userQuery, schedules) {
  if (!schedules || schedules.length === 0) {
    return `Sorry, no schedule found for '${userQuery}'.`;
  }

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

/**
 * Parses flexible reminder inputs (Name, Time, Frequency/Day).
 * Examples:
 *  "hanif 13:20" -> { name: "hanif", time: "13:20", freq: "daily" }
 *  "'Fernando' 13:20" -> { name: "'Fernando'", time: "13:20", freq: "daily" }
 *  "Hanif 08:00 senin" -> { name: "Hanif", time: "08:00", freq: "senin" }
 *  "'Fernando' 09:00 jumat" -> { name: "'Fernando'", time: "09:00", freq: "jumat" }
 */
function parseReminderInput(inputText) {
  let time = '08:00';
  let freq = 'daily';
  let input = inputText.trim();

  const VALID_DAYS = ['daily', 'setiap hari', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

  // Check if input has quoted name at the start e.g. 'Fernando' 13:20
  const quotedMatch = input.match(/^(['"][^'"]+['"])\s*(.*)$/);
  let name = '';
  let tokens = [];

  if (quotedMatch) {
    name = quotedMatch[1].trim();
    tokens = quotedMatch[2] ? quotedMatch[2].trim().split(/\s+/) : [];
    
    for (const tok of tokens) {
      if (!tok) continue;
      const tokLower = tok.toLowerCase();
      const timeRegex = /^([0-1]?[0-9]|2[0-3]):([0-5][0-9])$/;

      if (VALID_DAYS.includes(tokLower)) {
        let day = tokLower;
        if (day === 'setiap hari') day = 'daily';
        const dayMap = {
          monday: 'senin', tuesday: 'selasa', wednesday: 'rabu',
          thursday: 'kamis', friday: 'jumat', saturday: 'sabtu', sunday: 'minggu'
        };
        freq = dayMap[day] || day;
      } else if (timeRegex.test(tok)) {
        const match = tok.match(timeRegex);
        const hour = match[1].padStart(2, '0');
        const min = match[2];
        time = `${hour}:${min}`;
      }
    }
  } else {
    tokens = input.split(/\s+/);

    // Check if last token is day/freq
    const lastTokenLower = tokens[tokens.length - 1]?.toLowerCase();
    if (tokens.length >= 2 && VALID_DAYS.includes(lastTokenLower)) {
      let day = lastTokenLower;
      if (day === 'setiap hari') day = 'daily';
      const dayMap = {
        monday: 'senin', tuesday: 'selasa', wednesday: 'rabu',
        thursday: 'kamis', friday: 'jumat', saturday: 'sabtu', sunday: 'minggu'
      };
      freq = dayMap[day] || day;
      tokens.pop();
    }

    // Check if current last token is time HH:mm
    const potentialTime = tokens[tokens.length - 1];
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):([0-5][0-9])$/;
    if (tokens.length >= 2 && timeRegex.test(potentialTime)) {
      const match = potentialTime.match(timeRegex);
      const hour = match[1].padStart(2, '0');
      const min = match[2];
      time = `${hour}:${min}`;
      tokens.pop();
    }

    name = tokens.join(' ').trim();
  }

  return { name, time, freq };
}

// --- Main Handler ---

async function handler(req, res) {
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
    if (req.method === 'GET') {
      return res.status(200).send('Telegram Schedule Bot Webhook is active.');
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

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
        const rawInput = text.split(' ').slice(1).join(' ').trim();

        if (!rawInput || rawInput.toLowerCase() === 'status' || rawInput.toLowerCase() === 'my') {
          // Check active reminder status
          const rawData = await redisCommand('GET', `reminder:${chatId}`);
          if (rawData) {
            const reminder = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
            const timeStr = reminder.time || '08:00';
            const freqStr = reminder.freq === 'daily' ? 'Setiap Hari (Daily)' : `Setiap hari ${reminder.freq.toUpperCase()}`;
            await sendTelegramMessage(
              chatId,
              `⏰ Active Reminder:\n\n- Nama: '${reminder.name}'\n- Jam: ${timeStr} WIB\n- Frekuensi: ${freqStr}`
            );
          } else {
            await sendTelegramMessage(
              chatId,
              `❌ You have no active reminders.\n\nTo set a custom reminder, type:\n/remind <Nama> [Jam] [Hari]\n\nExamples:\n- /remind Hanif\n- /remind Hanif 07:30\n- /remind Hanif 08:00 senin\n- /remind 'Fernando' 09:00 jumat`
            );
          }
          return res.status(200).json({ ok: true });
        }

        if (rawInput.toLowerCase() === 'off' || rawInput.toLowerCase() === 'stop' || rawInput.toLowerCase() === 'delete') {
          // Remove active reminder
          await redisCommand('DEL', `reminder:${chatId}`);
          await redisCommand('SREM', 'reminders_list', String(chatId));
          await sendTelegramMessage(chatId, `🛑 Your schedule reminder has been turned off.`);
          return res.status(200).json({ ok: true });
        }

        // Parse user reminder configuration
        const { name, time, freq } = parseReminderInput(rawInput);

        if (!name) {
          await sendTelegramMessage(chatId, `❌ Please specify a valid name for reminder.\nExample: /remind Hanif 08:00 senin`);
          return res.status(200).json({ ok: true });
        }

        const reminderPayload = JSON.stringify({
          chatId: String(chatId),
          name: name,
          time: time,
          freq: freq,
          createdAt: new Date().toISOString()
        });

        await redisCommand('SET', `reminder:${chatId}`, reminderPayload);
        await redisCommand('SADD', 'reminders_list', String(chatId));

        const freqDisplay = freq === 'daily' ? 'setiap hari' : `setiap hari ${freq.toUpperCase()}`;

        await sendTelegramMessage(
          chatId,
          `✅ Reminder set successfully!\n\n- Nama Karyawan: '${name}'\n- Jam Reminder: ${time} WIB\n- Jadwal: ${freqDisplay}\n\nPerintah:\n- /remind status (Cek status)\n- /remind off (Matikan reminder)`
        );
        return res.status(200).json({ ok: true });
      }

      // Default slash command help
      const commandResponse = "Please type your name directly without any slashes to search for your schedule. Example: Hanif\n\nOr set a custom reminder:\n/remind <Nama> [Jam] [Hari]\nExample: /remind Hanif 08:00 senin";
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
    return res.status(200).json({ ok: false, error: error.message });
  }
}

module.exports = handler;
module.exports.default = handler;
