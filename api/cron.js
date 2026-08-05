/**
 * Vercel Cron Job Handler for Flexible Schedule Reminders
 * Endpoint: /api/cron
 *
 * Triggered automatically by Vercel Cron every hour (0 * * * *)
 */

// --- Redis REST Helper ---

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

// --- Date & Supabase Helpers ---

function getMondayOfCurrentWeek(d = new Date()) {
  const date = new Date(d);
  const day = date.getUTCDay();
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

async function fetchSchedules(userQuery) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseApiKey = process.env.SUPABASE_API_KEY;
  const supabaseAuth = process.env.SUPABASE_AUTHORIZATION_KEY || (supabaseApiKey ? `Bearer ${supabaseApiKey}` : '');

  if (!supabaseUrl || !supabaseApiKey) {
    throw new Error('Supabase environment variables are missing.');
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
    throw new Error(`Supabase Error [${response.status}]: ${errorBody}`);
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

  return `⏰ Schedule Reminder for ${userQuery}:\n${lines.join('\n')}`;
}

async function sendTelegramMessage(chatId, text) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return;

  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: text
    })
  });
}

// --- Main Cron Handler ---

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

  const now = new Date();
  // WIB is UTC+7
  const wibTime = new Date(now.getTime() + (7 * 60 * 60 * 1000));
  const currentWibHour = String(wibTime.getUTCHours()).padStart(2, '0');

  const daysID = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
  const currentWibDayName = daysID[wibTime.getUTCDay()];

  console.log(`⏰ Cron Running [WIB Time: ${currentWibHour}:00 WIB, Day: ${currentWibDayName}]`);

  try {
    const chatIds = await redisCommand('SMEMBERS', 'reminders_list');

    if (!chatIds || !Array.isArray(chatIds) || chatIds.length === 0) {
      console.log('No active reminders found in database.');
      return res.status(200).json({ ok: true, message: 'No active reminders found' });
    }

    let processedCount = 0;

    for (const chatId of chatIds) {
      try {
        const rawData = await redisCommand('GET', `reminder:${chatId}`);
        if (!rawData) continue;

        const reminder = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
        const name = reminder?.name;
        const timeStr = reminder?.time || '08:00';
        const freq = (reminder?.freq || 'daily').toLowerCase();

        // Extract hour from HH:mm
        const reminderHour = timeStr.split(':')[0].padStart(2, '0');

        const isHourMatch = reminderHour === currentWibHour;
        const isFreqMatch = freq === 'daily' || freq === currentWibDayName;

        console.log(`Checking chat ${chatId} (${name}): time=${timeStr}, freq=${freq} -> HourMatch=${isHourMatch}, FreqMatch=${isFreqMatch}`);

        if (isHourMatch && isFreqMatch && name) {
          const schedules = await fetchSchedules(name);
          const replyMessage = formatScheduleList(name, schedules);
          await sendTelegramMessage(chatId, replyMessage);
          processedCount++;
        }
      } catch (err) {
        console.error(`Error processing reminder for chat ${chatId}:`, err);
      }
    }

    console.log(`⏰ Cron Job completed. Processed ${processedCount} reminders.`);
    return res.status(200).json({ ok: true, processedReminders: processedCount });
  } catch (error) {
    console.error('Unhandled Cron error:', error);
    return res.status(200).json({ ok: false, error: error.message });
  }
}

module.exports = handler;
module.exports.default = handler;
