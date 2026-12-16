/**
 * Vercel Cron Job Handler for Daily Schedule Reminders
 * Endpoint: /api/cron
 */

const { polyfillResponse } = require('../lib/http');
const { getWibDate } = require('../lib/dates');
const { redisCommand } = require('../lib/redis');
const { fetchSchedules, fetchEmployeesByName } = require('../lib/supabase');
const {
  sendTelegramMessage,
  formatScheduleList,
  fetchCombinedWatchlistSchedules,
  hasBeOrQaEmployee,
  buildWeekdayFormReminder
} = require('../lib/telegram');

async function handler(req, res) {
  polyfillResponse(res);

  // Verify Cron Secret if CRON_SECRET environment variable is set
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers['authorization'];
    const expectedAuth = `Bearer ${cronSecret}`;
    if (authHeader !== expectedAuth) {
      console.warn('Unauthorized cron request: Invalid Cron Secret');
      return res.status(401).json({ error: 'Unauthorized: Invalid Cron Secret' });
    }
  }

  const currentWib = getWibDate();
  const currentDayOfWeek = currentWib.getUTCDay(); // 0: Sun, 1: Mon, ..., 6: Sat
  const isWeekday = currentDayOfWeek >= 1 && currentDayOfWeek <= 5;
  console.log(`⏰ Running Daily 18:00 WIB Cron Job Execution (WIB Day: ${currentDayOfWeek}, Weekday: ${isWeekday})...`);

  try {
    const chatIds = await redisCommand('SMEMBERS', 'reminders_list');

    if (!chatIds || !Array.isArray(chatIds) || chatIds.length === 0) {
      console.log('No active reminders found in database.');
      return res.status(200).json({ ok: true, message: 'No active reminders found' });
    }

    let processedCount = 0;

    // Parallel execution for high performance & fast execution
    await Promise.all(
      chatIds.map(async (chatId) => {
        try {
          const [rawData, rawWatchlist] = await Promise.all([
            redisCommand('GET', `reminder:${chatId}`),
            redisCommand('GET', `watchlist:${chatId}`)
          ]);

          const reminder = rawData
            ? (typeof rawData === 'string' ? JSON.parse(rawData) : rawData)
            : null;

          let watchNames = [];
          if (rawWatchlist) {
            watchNames = typeof rawWatchlist === 'string' ? JSON.parse(rawWatchlist) : rawWatchlist;
          }

          const days = reminder?.days;
          // Check if reminder is scheduled for current WIB day
          if (days && Array.isArray(days) && days.length > 0 && days.length < 7) {
            if (!days.includes(currentDayOfWeek)) {
              console.log(`Skipping reminder for chat ${chatId} because today (Day ${currentDayOfWeek}) is not in scheduled days: [${days.join(', ')}]`);
              return;
            }
          }

          const hasWatchlist = Array.isArray(watchNames) && watchNames.length > 0;
          const reminderName = reminder?.name;

          if (!hasWatchlist && !reminderName) {
            return;
          }

          let footerText = '';
          let replyMarkup = null;

          if (isWeekday) {
            let isBeOrQa = false;
            try {
              if (reminderName) {
                const employees = await fetchEmployeesByName(reminderName);
                isBeOrQa = hasBeOrQaEmployee(employees);
              } else if (hasWatchlist) {
                const employeeLists = await Promise.all(
                  watchNames.map(name => fetchEmployeesByName(name).catch(() => []))
                );
                isBeOrQa = employeeLists.some(list => hasBeOrQaEmployee(list));
              }
            } catch (roleErr) {
              console.error(`Error checking employee role for chat ${chatId}:`, roleErr);
              isBeOrQa = false;
            }

            const formReminder = buildWeekdayFormReminder(isBeOrQa);
            footerText = formReminder.footerText;
            replyMarkup = formReminder.replyMarkup;
          }

          const footerSuffix = footerText ? `\n\n${footerText}` : '';

          if (hasWatchlist) {
            const replyMessage = await fetchCombinedWatchlistSchedules(watchNames);
            const reminderText = `⏰ [REMINDER] Daily Team Watchlist (18:00 WIB):\n\n${replyMessage}${footerSuffix}`;
            await sendTelegramMessage(chatId, reminderText, replyMarkup);
            processedCount++;
          } else {
            const schedules = await fetchSchedules(reminderName);
            const replyMessage = formatScheduleList(reminderName, schedules);
            const reminderText = `⏰ [REMINDER] Daily Schedule (18:00 WIB):\n\n${replyMessage}${footerSuffix}`;
            await sendTelegramMessage(chatId, reminderText, replyMarkup);
            processedCount++;
          }
        } catch (err) {
          console.error(`Error processing reminder for chat ${chatId}:`, err);
          // Self-cleaning: If bot is blocked (403) or chat not found (400), clean up stale database entries automatically!
          if (err.message && (err.message.includes('403') || err.message.includes('400') || err.message.includes('blocked') || err.message.includes('not found'))) {
            console.log(`🧹 Self-cleaning stale reminder for inactive chatId ${chatId}...`);
            await redisCommand('SREM', 'reminders_list', String(chatId));
            await redisCommand('DEL', `reminder:${chatId}`);
            await redisCommand('DEL', `watchlist:${chatId}`);
          }
        }
      })
    );

    console.log(`⏰ Daily 18:00 WIB Cron Job completed. Processed ${processedCount} reminders.`);
    return res.status(200).json({ ok: true, processedReminders: processedCount });
  } catch (error) {
    console.error('Unhandled Cron error:', error);
    return res.status(200).json({ ok: false, error: error.message });
  }
}

module.exports = handler;
module.exports.default = handler;
