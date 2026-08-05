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

async function sendTelegramMessage(chatId, text, replyMarkup = null) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN environment variable is missing.');
    return;
  }

  console.log(`Sending Telegram message to chat ${chatId}: "${text.substring(0, 50)}..."`);
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  
  const payload = {
    chat_id: chatId,
    text: text
  };

  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error(`Telegram API Error [${response.status}]:`, errText);
  } else {
    console.log(`Telegram message successfully sent to ${chatId}`);
  }
}

async function sendTelegramDocument(chatId, filename, fileContent, caption) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN environment variable is missing.');
    return;
  }

  console.log(`Sending Telegram document '${filename}' to chat ${chatId}`);
  const url = `https://api.telegram.org/bot${botToken}/sendDocument`;

  const formData = new FormData();
  formData.append('chat_id', String(chatId));
  if (caption) {
    formData.append('caption', caption);
  }

  const fileBlob = new Blob([fileContent], { type: 'text/calendar' });
  formData.append('document', fileBlob, filename);

  const response = await fetch(url, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error(`Telegram API sendDocument Error [${response.status}]:`, errText);
  } else {
    console.log(`Telegram document '${filename}' successfully sent to ${chatId}`);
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

async function fetchCombinedWatchlistSchedules(names) {
  const results = await Promise.all(
    names.map(name => fetchSchedules(name).catch(err => {
      console.error(`Error fetching schedule for '${name}':`, err);
      return [];
    }))
  );

  const combinedSchedules = results.flat();

  if (combinedSchedules.length === 0) {
    return `👥 No schedules found for watched members: ${names.join(', ')}.`;
  }

  combinedSchedules.sort((a, b) => (a.date > b.date ? 1 : -1));

  return formatScheduleListWithHeader(`👥 Watchlist Combined Schedules (${names.join(', ')}):`, combinedSchedules, true);
}

/**
 * Generates an iCalendar (.ics) string for a list of schedules.
 * @param {string} userQuery 
 * @param {Array} schedules 
 * @returns {string}
 */
function generateIcsCalendar(userQuery, schedules) {
  const groupedMap = new Map();

  for (const item of schedules) {
    const employeeName = Array.isArray(item.employees)
      ? item.employees[0]?.name
      : (item.employees?.name || 'Unknown');
    const date = item.date; // YYYY-MM-DD
    const projectName = item.project_name ? item.project_name.trim() : 'N/A';

    const key = `${employeeName}___${date}`;

    if (!groupedMap.has(key)) {
      groupedMap.set(key, { employeeName, date, projects: [] });
    }

    const group = groupedMap.get(key);
    if (!group.projects.includes(projectName)) {
      group.projects.push(projectName);
    }
  }

  const dtstamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  let vevents = '';
  let index = 1;

  for (const group of groupedMap.values()) {
    const dateFormatted = group.date.replace(/-/g, '');
    
    const startDate = new Date(`${group.date}T00:00:00Z`);
    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + 1);
    const nextDateFormatted = endDate.toISOString().split('T')[0].replace(/-/g, '');

    const projectsStr = group.projects.join(', ');
    const summary = `💻 Proyek: ${projectsStr}`;
    const description = `Jadwal Kerja Proyek (${projectsStr}) untuk ${group.employeeName}`;
    const uid = `sched-${index++}-${dateFormatted}@weekend-schedule`;

    vevents += 
`BEGIN:VEVENT
UID:${uid}
DTSTAMP:${dtstamp}
DTSTART;VALUE=DATE:${dateFormatted}
DTEND;VALUE=DATE:${nextDateFormatted}
SUMMARY:${summary}
DESCRIPTION:${description}
STATUS:CONFIRMED
END:VEVENT
`;
  }

  return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Weekend Schedule Bot//ID
CALSCALE:GREGORIAN
METHOD:PUBLISH
X-WR-CALNAME:Jadwal Proyek ${userQuery}
${vevents}END:VCALENDAR`;
}

module.exports = {
  getRequestBody,
  sendTelegramMessage,
  sendTelegramDocument,
  formatScheduleList,
  formatScheduleListWithHeader,
  fetchCombinedWatchlistSchedules,
  generateIcsCalendar
};
