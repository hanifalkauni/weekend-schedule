/**
 * Telegram API & Message Formatting Helpers
 */

const { formatDateID } = require('./dates');
const { fetchSchedules } = require('./supabase');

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

function splitMessageText(text, maxLength = 3900) {
  if (!text || text.length <= maxLength) {
    return [text];
  }

  const chunks = [];
  let currentChunk = '';
  const lines = text.split('\n');

  for (const line of lines) {
    if ((currentChunk + '\n' + line).length > maxLength) {
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
      }
      currentChunk = line;
    } else {
      currentChunk += (currentChunk ? '\n' : '') + line;
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

async function sendTelegramMessage(chatId, text, replyMarkup = null) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN environment variable is missing.');
    return;
  }

  const chunks = splitMessageText(text, 3900);
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  for (let i = 0; i < chunks.length; i++) {
    const isLastChunk = (i === chunks.length - 1);
    const chunkText = chunks[i];

    console.log(`Sending Telegram message chunk ${i + 1}/${chunks.length} to chat ${chatId}...`);

    const payload = {
      chat_id: chatId,
      text: chunkText
    };

    if (isLastChunk && replyMarkup) {
      payload.reply_markup = replyMarkup;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`Telegram API Error [${response.status}]: ${errorBody}`);
      if (errorBody.includes('403') || errorBody.includes('400') || errorBody.includes('blocked') || errorBody.includes('not found')) {
        throw new Error(`Telegram API Error [${response.status}]: ${errorBody}`);
      }
    } else {
      console.log(`Telegram message chunk ${i + 1}/${chunks.length} successfully sent to ${chatId}`);
    }
  }
}

async function sendTelegramDocument(chatId, filename, fileBuffer, caption = '') {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN environment variable is missing.');
    return;
  }

  console.log(`Sending Telegram Document '${filename}' to chat ${chatId}...`);
  const url = `https://api.telegram.org/bot${botToken}/sendDocument`;

  const boundary = `----WebKitFormBoundary${Math.random().toString(36).substring(2)}`;
  const buffer = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer, 'utf-8');

  let body = '';
  body += `--${boundary}\r\n`;
  body += `Content-Disposition: form-data; name="chat_id"\r\n\r\n${chatId}\r\n`;

  if (caption) {
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="caption"\r\n\r\n${caption}\r\n`;
  }

  body += `--${boundary}\r\n`;
  body += `Content-Disposition: form-data; name="document"; filename="${filename}"\r\n`;
  body += `Content-Type: text/calendar\r\n\r\n`;

  const footer = `\r\n--${boundary}--\r\n`;

  const payload = Buffer.concat([
    Buffer.from(body, 'utf-8'),
    buffer,
    Buffer.from(footer, 'utf-8')
  ]);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`
    },
    body: payload
  });

  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Telegram API Error [${response.status}]: ${errorBody}`);
  } else {
    console.log(`Telegram document successfully sent to ${chatId}`);
  }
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
    return `• ${group.employeeName} (${formattedDate}): ${projectsStr}`;
  });

  return `Schedule Found For ${userQuery}:\n\n${lines.join('\n')}`;
}

function formatScheduleListWithHeader(headerTitle, schedules, showEmployeeName = true) {
  if (!schedules || schedules.length === 0) {
    return `${headerTitle}\n\nNo schedule data available.`;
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
    if (showEmployeeName) {
      return `• ${group.employeeName} (${formattedDate}): ${projectsStr}`;
    }
    return `• ${formattedDate}: ${projectsStr}`;
  });

  return `${headerTitle}\n\n${lines.join('\n')}`;
}

async function fetchCombinedWatchlistSchedules(namesArray) {
  if (!namesArray || !Array.isArray(namesArray) || namesArray.length === 0) {
    return 'Your watchlist is empty.';
  }

  const allSchedulesPromises = namesArray.map(async (name) => {
    try {
      const list = await fetchSchedules(name);
      return { name, list };
    } catch (e) {
      return { name, list: [] };
    }
  });

  const results = await Promise.all(allSchedulesPromises);

  const sections = [];
  for (const res of results) {
    if (!res.list || res.list.length === 0) {
      sections.push(`📌 ${res.name}:\n• No schedules found.`);
    } else {
      const formatted = formatScheduleList(res.name, res.list);
      sections.push(`📌 ${formatted}`);
    }
  }

  return `👥 Combined Watchlist Schedules (${namesArray.length} Members):\n\n${sections.join('\n\n')}`;
}

function generateIcsCalendar(userQuery, schedules) {
  const events = [];

  for (const item of schedules) {
    const employeeName = Array.isArray(item.employees)
      ? item.employees[0]?.name
      : (item.employees?.name || userQuery);
    const dateStr = item.date;
    const projName = item.project_name ? item.project_name.trim() : 'Project Work';

    const dateClean = dateStr.replace(/-/g, '');
    const uid = `schedule-${dateClean}-${employeeName.replace(/[^a-zA-Z0-9]/g, '')}-${Math.random().toString(36).substring(2, 7)}@weekend-schedule`;

    const nowIso = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    const eventBlock = [
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${nowIso}`,
      `DTSTART;VALUE=DATE:${dateClean}`,
      `SUMMARY:${projName} - ${employeeName}`,
      `DESCRIPTION:Assignment for ${employeeName} on project ${projName}`,
      'STATUS:CONFIRMED',
      'END:VEVENT'
    ].join('\r\n');

    events.push(eventBlock);
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Weekend Schedule Bot//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR'
  ].join('\r\n');
}

const CHECKOUT_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSda0MLJ0BxT8mp5z4K9EZL8WAVGYI1FBIRRCSczSMhQbrWhtg/viewform';
const UTILIZATION_TRACKER_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdnmzOzGhXii8VIuS8brWCHEpL06BEfekK4jk3o-wEbm-npSg/viewform';

function isBeOrQaRole(jobTitle) {
  if (!jobTitle || typeof jobTitle !== 'string') {
    return false;
  }

  const normalized = jobTitle.trim().toLowerCase();
  if (
    normalized.includes('backend') ||
    normalized.includes('back-end') ||
    normalized.includes('back end') ||
    normalized.includes('quality assurance') ||
    /\b(be|qa)\b/.test(normalized)
  ) {
    return true;
  }

  return false;
}

function hasBeOrQaEmployee(employees) {
  return Array.isArray(employees) && employees.some(emp => isBeOrQaRole(emp?.job_title));
}

function buildWeekdayFormReminder(includeUtilizationTracker = false) {
  const buttons = [
    [{ text: '📝 Checkout - Work from Home', url: CHECKOUT_FORM_URL }]
  ];

  if (includeUtilizationTracker) {
    buttons.push([{ text: '📊 Team Utilization Tracker', url: UTILIZATION_TRACKER_URL }]);
  }

  const footerText = includeUtilizationTracker
    ? [
        '────────────────────',
        '📝 Pengingat Harian (Weekday):',
        'Jangan lupa mengisi form berikut hari ini melalui tombol di bawah ini:',
        '• Checkout - Work from Home',
        '• Team Utilization Tracker (BE & QA)'
      ].join('\n')
    : [
        '────────────────────',
        '📝 Pengingat Harian (Weekday):',
        'Jangan lupa mengisi form Checkout - Work from Home hari ini melalui tombol di bawah ini.'
      ].join('\n');

  return {
    footerText,
    replyMarkup: {
      inline_keyboard: buttons
    }
  };
}

module.exports = {
  CHECKOUT_FORM_URL,
  UTILIZATION_TRACKER_URL,
  getRequestBody,
  sendTelegramMessage,
  sendTelegramDocument,
  formatScheduleList,
  formatScheduleListWithHeader,
  fetchCombinedWatchlistSchedules,
  generateIcsCalendar,
  isBeOrQaRole,
  hasBeOrQaEmployee,
  buildWeekdayFormReminder
};
