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
  // Parallel fetch using Promise.all for high performance & scalability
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

module.exports = {
  getRequestBody,
  sendTelegramMessage,
  formatScheduleList,
  formatScheduleListWithHeader,
  fetchCombinedWatchlistSchedules
};
