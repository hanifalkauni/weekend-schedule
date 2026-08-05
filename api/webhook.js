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

function getWibDate(d = new Date()) {
  return new Date(d.getTime() + (7 * 60 * 60 * 1000));
}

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

/**
 * Queries Supabase REST API for schedule records matching project_name within the date window.
 * @param {string} projectQuery
 * @returns {Promise<Array>}
 */
async function fetchSchedulesByProject(projectQuery) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseApiKey = process.env.SUPABASE_API_KEY;
  const supabaseAuth = process.env.SUPABASE_AUTHORIZATION_KEY || (supabaseApiKey ? `Bearer ${supabaseApiKey}` : '');

  if (!supabaseUrl || !supabaseApiKey) {
    throw new Error('Supabase environment variables are missing.');
  }

  const isExactMatch = projectQuery.length >= 2 && (
    (projectQuery.startsWith("'") && projectQuery.endsWith("'")) ||
    (projectQuery.startsWith('"') && projectQuery.endsWith('"'))
  );

  const cleanQuery = isExactMatch ? projectQuery.slice(1, -1).trim() : projectQuery.trim();
  const ilikePattern = isExactMatch ? cleanQuery : `*${cleanQuery}*`;

  const monday = getMondayOfCurrentWeek();
  const sundayFourWeeks = getSundayFourWeeksAhead(monday);

  const startDate = formatDateISO(monday);
  const endDate = formatDateISO(sundayFourWeeks);

  const selectParam = encodeURIComponent('date,employee_nik,project_name,employees!inner(name)');
  const ilikeParam = encodeURIComponent(ilikePattern);

  const queryUrl = `${supabaseUrl}/rest/v1/schedules?select=${selectParam}&date=gte.${startDate}&date=lte.${endDate}&project_name=ilike.${ilikeParam}&order=date.asc`;

  console.log(`Fetching Supabase schedules by project (exactMatch=${isExactMatch}) with URL: ${queryUrl}`);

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
 * Queries Supabase REST API for schedules within a specific date range or exact date.
 * @param {string} startDateISO YYYY-MM-DD
 * @param {string} [endDateISO] YYYY-MM-DD (optional)
 * @returns {Promise<Array>}
 */
async function fetchSchedulesByDateRange(startDateISO, endDateISO) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseApiKey = process.env.SUPABASE_API_KEY;
  const supabaseAuth = process.env.SUPABASE_AUTHORIZATION_KEY || (supabaseApiKey ? `Bearer ${supabaseApiKey}` : '');

  if (!supabaseUrl || !supabaseApiKey) {
    throw new Error('Supabase environment variables are missing.');
  }

  const selectParam = encodeURIComponent('date,employee_nik,project_name,employees!inner(name)');

  let dateQuery = `date=eq.${startDateISO}`;
  if (endDateISO) {
    dateQuery = `date=gte.${startDateISO}&date=lte.${endDateISO}`;
  }

  const queryUrl = `${supabaseUrl}/rest/v1/schedules?select=${selectParam}&${dateQuery}&order=date.asc`;

  console.log(`Fetching Supabase schedules by date range with URL: ${queryUrl}`);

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

function formatScheduleListWithHeader(headerText, schedules, showDate = true) {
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
    if (showDate) {
      const formattedDate = formatDateID(group.date);
      return `${group.employeeName} - ${projectsStr} | ${formattedDate}`;
    }
    return `${group.employeeName} - ${projectsStr}`;
  });

  return `${headerText}\n${lines.join('\n')}`;
}

/**
 * Fetches schedules for multiple names and returns a combined formatted response string.
 * @param {Array<string>} names 
 * @returns {Promise<string>}
 */
async function fetchCombinedWatchlistSchedules(names) {
  let combinedSchedules = [];

  for (const name of names) {
    try {
      const results = await fetchSchedules(name);
      if (Array.isArray(results)) {
        combinedSchedules.push(...results);
      }
    } catch (err) {
      console.error(`Error fetching schedule for watchlist name '${name}':`, err);
    }
  }

  if (combinedSchedules.length === 0) {
    return `👥 No schedules found for watched members: ${names.join(', ')}.`;
  }

  // Sort by date ascending
  combinedSchedules.sort((a, b) => (a.date > b.date ? 1 : -1));

  return formatScheduleListWithHeader(`👥 Watchlist Combined Schedules (${names.join(', ')}):`, combinedSchedules, true);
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

    // Case 1: Command (e.g. /start, /remind, /today, /tomorrow, /weekend, /thisweek, /project, /watch)
    if (text.startsWith('/')) {
      const lowerText = text.toLowerCase();

      // Feature 1: Handle /today or /hariini
      if (lowerText === '/today' || lowerText === '/hariini') {
        const nowWib = getWibDate();
        const todayISO = formatDateISO(nowWib);
        const formattedTitleDate = formatDateID(todayISO);

        const schedules = await fetchSchedulesByDateRange(todayISO);

        if (!schedules || schedules.length === 0) {
          await sendTelegramMessage(chatId, `📅 No schedules found for Today (${formattedTitleDate}).`);
        } else {
          const reply = formatScheduleListWithHeader(`📅 Schedules For Today (${formattedTitleDate}):`, schedules, false);
          await sendTelegramMessage(chatId, reply);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 1: Handle /tomorrow or /besok
      if (lowerText === '/tomorrow' || lowerText === '/besok') {
        const tomWib = getWibDate();
        tomWib.setUTCDate(tomWib.getUTCDate() + 1);
        const tomISO = formatDateISO(tomWib);
        const formattedTitleDate = formatDateID(tomISO);

        const schedules = await fetchSchedulesByDateRange(tomISO);

        if (!schedules || schedules.length === 0) {
          await sendTelegramMessage(chatId, `📅 No schedules found for Tomorrow (${formattedTitleDate}).`);
        } else {
          const reply = formatScheduleListWithHeader(`📅 Schedules For Tomorrow (${formattedTitleDate}):`, schedules, false);
          await sendTelegramMessage(chatId, reply);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 1: Handle /weekend or /akhirpekan
      if (lowerText === '/weekend' || lowerText === '/akhirpekan') {
        const monday = getMondayOfCurrentWeek();
        const saturday = new Date(monday);
        saturday.setUTCDate(saturday.getUTCDate() + 5);
        const sunday = new Date(monday);
        sunday.setUTCDate(sunday.getUTCDate() + 6);

        const satISO = formatDateISO(saturday);
        const sunISO = formatDateISO(sunday);

        const schedules = await fetchSchedulesByDateRange(satISO, sunISO);

        if (!schedules || schedules.length === 0) {
          await sendTelegramMessage(chatId, `🏖️ No schedules found for this Weekend.`);
        } else {
          const reply = formatScheduleListWithHeader(`🏖️ Schedules For Weekend (${formatDateID(satISO)} - ${formatDateID(sunISO)}):`, schedules, true);
          await sendTelegramMessage(chatId, reply);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 1: Handle /thisweek or /mingguini
      if (lowerText === '/thisweek' || lowerText === '/mingguini') {
        const monday = getMondayOfCurrentWeek();
        const sunday = new Date(monday);
        sunday.setUTCDate(sunday.getUTCDate() + 6);

        const monISO = formatDateISO(monday);
        const sunISO = formatDateISO(sunday);

        const schedules = await fetchSchedulesByDateRange(monISO, sunISO);

        if (!schedules || schedules.length === 0) {
          await sendTelegramMessage(chatId, `📆 No schedules found for This Week.`);
        } else {
          const reply = formatScheduleListWithHeader(`📆 Schedules For This Week (${formatDateID(monISO)} - ${formatDateID(sunISO)}):`, schedules, true);
          await sendTelegramMessage(chatId, reply);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 2: Handle /project or /proyek command
      if (lowerText.startsWith('/project') || lowerText.startsWith('/proyek')) {
        const rawQuery = text.split(' ').slice(1).join(' ').trim();
        if (!rawQuery) {
          await sendTelegramMessage(chatId, `📊 Please specify a project name.\nExample: /project PASGAR or /project 'CITA 2'`);
          return res.status(200).json({ ok: true });
        }

        try {
          const schedules = await fetchSchedulesByProject(rawQuery);
          if (!schedules || schedules.length === 0) {
            await sendTelegramMessage(chatId, `📊 No schedules found for Project '${rawQuery}'.`);
          } else {
            const reply = formatScheduleListWithHeader(`📊 Schedules For Project '${rawQuery}':`, schedules, true);
            await sendTelegramMessage(chatId, reply);
          }
        } catch (err) {
          console.error('Error in /project command:', err);
          await sendTelegramMessage(chatId, `Sorry, an error occurred while searching project '${rawQuery}'.`);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 3: Handle /watch and /watchlist commands
      if (lowerText.startsWith('/watch') || lowerText.startsWith('/watchlist') || lowerText.startsWith('/pantau')) {
        const rawInput = text.split(' ').slice(1).join(' ').trim();

        if (lowerText === '/watchlist' || !rawInput || rawInput.toLowerCase() === 'status' || rawInput.toLowerCase() === 'my') {
          // Fetch watchlist from Redis
          const rawData = await redisCommand('GET', `watchlist:${chatId}`);
          let names = [];
          if (rawData) {
            names = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
          }

          if (!names || !Array.isArray(names) || names.length === 0) {
            await sendTelegramMessage(
              chatId,
              `👥 Your team watchlist is empty.\n\nTo add team members to your watchlist, type:\n/watch Nama1, Nama2, Nama3\nExample: /watch Naufal, Reza, Hanif`
            );
          } else {
            const combinedMsg = await fetchCombinedWatchlistSchedules(names);
            await sendTelegramMessage(chatId, combinedMsg);
          }
          return res.status(200).json({ ok: true });
        }

        if (rawInput.toLowerCase() === 'off' || rawInput.toLowerCase() === 'clear' || rawInput.toLowerCase() === 'stop') {
          await redisCommand('DEL', `watchlist:${chatId}`);
          await sendTelegramMessage(chatId, `🛑 Your team watchlist has been cleared.`);
          return res.status(200).json({ ok: true });
        }

        // Parse comma-separated names
        const names = rawInput.split(',').map(n => n.trim()).filter(n => n.length > 0);
        if (names.length === 0) {
          await sendTelegramMessage(chatId, `❌ Please specify valid names separated by comma.\nExample: /watch Naufal, Reza, Hanif`);
          return res.status(200).json({ ok: true });
        }

        await redisCommand('SET', `watchlist:${chatId}`, JSON.stringify(names));

        await sendTelegramMessage(
          chatId,
          `👥 Watchlist updated successfully!\n\nYou are now watching ${names.length} team members: ${names.join(', ')}.\n\nCommands:\n- /watchlist (View combined schedules)\n- /watch off (Clear watchlist)`
        );
        return res.status(200).json({ ok: true });
      }

      // Handle /remind commands
      if (lowerText.startsWith('/remind') || lowerText.startsWith('/reminder')) {
        const rawInput = text.split(' ').slice(1).join(' ').trim();

        if (!rawInput || rawInput.toLowerCase() === 'status' || rawInput.toLowerCase() === 'my') {
          // Check active reminder status
          const rawData = await redisCommand('GET', `reminder:${chatId}`);
          if (rawData) {
            const reminder = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
            await sendTelegramMessage(
              chatId,
              `⏰ Active Reminder:\n\n- Target: ${reminder.name}\n- Jadwal: Setiap Hari jam 18:00 WIB`
            );
          } else {
            await sendTelegramMessage(
              chatId,
              `❌ You have no active reminders.\n\nTo set a daily 18:00 WIB reminder, type:\n/remind <Nama>\n\nExamples:\n- /remind Hanif\n- /remind 'Fernando'`
            );
          }
          return res.status(200).json({ ok: true });
        }

        if (rawInput.toLowerCase() === 'off' || rawInput.toLowerCase() === 'stop' || rawInput.toLowerCase() === 'delete') {
          // Remove active reminder
          await redisCommand('DEL', `reminder:${chatId}`);
          await redisCommand('SREM', 'reminders_list', String(chatId));
          await sendTelegramMessage(chatId, `🛑 Your daily schedule reminder has been turned off.`);
          return res.status(200).json({ ok: true });
        }

        // Set reminder for specified name
        const nameToRemind = rawInput;

        const reminderPayload = JSON.stringify({
          chatId: String(chatId),
          name: nameToRemind,
          createdAt: new Date().toISOString()
        });

        await redisCommand('SET', `reminder:${chatId}`, reminderPayload);
        await redisCommand('SADD', 'reminders_list', String(chatId));

        await sendTelegramMessage(
          chatId,
          `✅ Reminder set successfully!\n\n- Target: ${nameToRemind}\n- Jadwal Reminder: Setiap Hari jam 18:00 WIB\n\nPerintah:\n- /remind status (Cek status)\n- /remind off (Matikan reminder)`
        );
        return res.status(200).json({ ok: true });
      }

      // Handle /start, /help, /bantuan commands
      if (lowerText === '/start' || lowerText === '/help' || lowerText === '/bantuan') {
        const helpMessage = 
`🤖 Telegram Project Schedule Bot - Panduan Penggunaan

📌 1. Pencarian Jadwal Karyawan
• Ketik nama langsung: Hanif
• Pencarian nama persis (Exact Match): 'Fernando'

📌 2. Shortcut Filter Jadwal Cepat
• /today atau /hariini : Jadwal tim HARI INI
• /tomorrow atau /besok : Jadwal tim BESOK
• /weekend atau /akhirpekan : Jadwal proyek Sabtu & Minggu
• /thisweek atau /mingguini : Ringkasan jadwal tim minggu ini

📌 3. Pencarian Berdasarkan Proyek
• /project <NamaProyek> : Cari anggota yang bertugas di proyek
  Contoh: /project PASGAR atau /project 'CITA 2'

📌 4. Fitur Multi-Watchlist Tim
• /watch Nama1, Nama2 : Pantau banyak anggota sekaligus
  Contoh: /watch Naufal, Reza, Hanif
• /watchlist : Tampilkan jadwal gabungan tim di watchlist
• /watch off : Hapus daftar watchlist

📌 5. Reminder Otomatis Harian (18:00 WIB)
• /remind <Nama> : Berlangganan jadwal harian jam 18:00 WIB
  Contoh: /remind Hanif
• /remind status : Cek status reminder aktif
• /remind off : Mematikan reminder harian`;

        await sendTelegramMessage(chatId, helpMessage);
        return res.status(200).json({ ok: true });
      }

      // Default slash command help
      const commandResponse = 
`🤖 Perintah Tidak Dikenal

Gunakan /help atau /start untuk melihat panduan penggunaan bot secara lengkap.`;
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
