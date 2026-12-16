/**
 * Telegram Project Schedule Bot - Vercel Serverless Webhook Handler
 */

const { polyfillResponse } = require('../lib/http');
const { getWibDate, formatDateISO, formatDateID, getMondayOfCurrentWeek, parseReminderDays, formatReminderDays } = require('../lib/dates');
const { redisCommand } = require('../lib/redis');
const { fetchSchedules, fetchSchedulesByProject, fetchSchedulesByDateRange } = require('../lib/supabase');
const {
  getRequestBody,
  sendTelegramMessage,
  sendTelegramDocument,
  formatScheduleList,
  formatScheduleListWithHeader,
  fetchCombinedWatchlistSchedules,
  generateIcsCalendar
} = require('../lib/telegram');
const schedulesHandler = require('./schedules');
const cronHandler = require('./cron');

const HELP_MESSAGE = 
`🤖 Telegram Project Schedule Bot - Panduan Penggunaan

📌 1. Pencarian Jadwal Karyawan
• Ketik nama langsung: Hanif
• Ketik beberapa nama sekaligus (pisahkan koma): Hanif, Naufal, Reza
• Pencarian nama persis (Exact Match): 'Fernando'

📌 2. Shortcut Filter Jadwal Cepat
• /today atau /hariini : Jadwal tim HARI INI
• /tomorrow atau /besok : Jadwal tim BESOK
• /weekend atau /akhirpekan : Jadwal proyek Sabtu & Minggu
• /thisweek atau /mingguini : Ringkasan jadwal tim minggu ini
• /myweek <Nama> atau /jadwalsaya <Nama> : Jadwal seseorang minggu ini saja

📌 3. Pencarian Berdasarkan Proyek
• /project <NamaProyek> : Cari anggota yang bertugas di proyek
  Contoh: /project PASGAR atau /project 'CITA 2'

📌 4. Fitur Multi-Watchlist Tim
• /watch Nama1, Nama2 : Pantau banyak anggota sekaligus
  Contoh: /watch Naufal, Reza, Hanif
• /watchlist : Tampilkan jadwal gabungan tim di watchlist
• /watch off : Hapus daftar watchlist

📌 5. Export ke Google / Apple Calendar (.ics)
• /export <Nama> : Unduh file kalender (.ics) jadwal proyek
  Contoh: /export Hanif atau /export 'Fernando'

📌 6. Reminder Otomatis Harian (18:00 WIB)
• /remind <Nama> : Berlangganan harian (default: Setiap Hari)
  Contoh: /remind Hanif
• /remind <Nama> <Hari> : Berlangganan hari tertentu saja
  Contoh: /remind Hanif Senin, Jumat atau /remind Hanif weekdays
• /remind status : Cek status reminder aktif
• /remind off : Mematikan reminder harian
• Bonus Weekday (Senin-Jumat): Disertai pengingat link Checkout WFH & Team Utilization Tracker (khusus BE & QA)`;

const MINI_APP_BUTTON = {
  inline_keyboard: [
    [
      {
        text: '🚀 Buka Schedule App [BETA]',
        web_app: { url: 'https://weekend-schedule-psi.vercel.app/app?v=4' }
      }
    ]
  ]
};

async function handler(req, res) {
  polyfillResponse(res);

  try {
    const reqUrl = req.url || '';

    // Route Delegation 1: If request url is for /api/cron, delegate directly to cronHandler
    if (reqUrl.includes('/api/cron')) {
      console.log('Delegating /api/cron request to cronHandler...');
      return cronHandler(req, res);
    }

    // Route Delegation 2: If request url is for /api/schedules, delegate directly to schedulesHandler
    if (reqUrl.includes('/api/schedules') || reqUrl.includes('filter=') || (reqUrl.includes('/api/') && reqUrl.includes('q='))) {
      console.log('Delegating /api/schedules request to schedulesHandler...');
      return schedulesHandler(req, res);
    }

    // Verify Telegram Secret Token if TELEGRAM_SECRET_TOKEN environment variable is set
    const telegramSecretToken = process.env.TELEGRAM_SECRET_TOKEN;
    if (telegramSecretToken) {
      const secretHeader = req.headers ? req.headers['x-telegram-bot-api-secret-token'] : undefined;
      if (secretHeader !== telegramSecretToken) {
        console.warn('Unauthorized webhook request: Invalid Telegram Secret Token');
        return res.status(401).json({ error: 'Unauthorized: Invalid Secret Token' });
      }
    }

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

    // Command Router
    if (text.startsWith('/')) {
      const lowerText = text.toLowerCase();

      // /start, /help, /bantuan (Includes BETA Mini App Button)
      if (lowerText === '/start' || lowerText === '/help' || lowerText === '/bantuan') {
        await sendTelegramMessage(chatId, HELP_MESSAGE, MINI_APP_BUTTON);
        return res.status(200).json({ ok: true });
      }

      // Feature 1: /today, /hariini
      if (lowerText === '/today' || lowerText === '/hariini') {
        const nowWib = getWibDate();
        const todayISO = formatDateISO(nowWib);
        const formattedTitleDate = formatDateID(todayISO);

        const schedules = await fetchSchedulesByDateRange(todayISO);

        if (!schedules || schedules.length === 0) {
          await sendTelegramMessage(chatId, `📅 No schedules found for Today (${formattedTitleDate}).`);
        } else {
          const reply = formatScheduleListWithHeader(`📅 Schedules For Today (${formattedTitleDate}):`, schedules, true);
          await sendTelegramMessage(chatId, reply);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 1: /tomorrow, /besok
      if (lowerText === '/tomorrow' || lowerText === '/besok') {
        const tomWib = getWibDate();
        tomWib.setUTCDate(tomWib.getUTCDate() + 1);
        const tomISO = formatDateISO(tomWib);
        const formattedTitleDate = formatDateID(tomISO);

        const schedules = await fetchSchedulesByDateRange(tomISO);

        if (!schedules || schedules.length === 0) {
          await sendTelegramMessage(chatId, `📅 No schedules found for Tomorrow (${formattedTitleDate}).`);
        } else {
          const reply = formatScheduleListWithHeader(`📅 Schedules For Tomorrow (${formattedTitleDate}):`, schedules, true);
          await sendTelegramMessage(chatId, reply);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 1: /weekend, /akhirpekan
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

      // Feature 1: /thisweek, /mingguini (Grouped & sent per day)
      if (lowerText === '/thisweek' || lowerText === '/mingguini') {
        const monday = getMondayOfCurrentWeek();
        const sunday = new Date(monday);
        sunday.setUTCDate(sunday.getUTCDate() + 6);

        const monISO = formatDateISO(monday);
        const sunISO = formatDateISO(sunday);

        const schedules = await fetchSchedulesByDateRange(monISO, sunISO);

        if (!schedules || schedules.length === 0) {
          await sendTelegramMessage(chatId, `📆 Tidak ada jadwal ditemukan untuk minggu ini (${formatDateID(monISO)} - ${formatDateID(sunISO)}).`);
          return res.status(200).json({ ok: true });
        }

        // Group schedules by date
        const dateMap = new Map();
        for (const item of schedules) {
          const d = item.date;
          if (!dateMap.has(d)) {
            dateMap.set(d, []);
          }
          dateMap.get(d).push(item);
        }

        // Sort dates chronologically and send 1 message per day
        const sortedDates = Array.from(dateMap.keys()).sort();

        for (const dateStr of sortedDates) {
          const daySchedules = dateMap.get(dateStr);
          const formattedTitleDate = formatDateID(dateStr);
          const reply = formatScheduleListWithHeader(`📅 Jadwal ${formattedTitleDate}:`, daySchedules, false);
          await sendTelegramMessage(chatId, reply);
        }

        return res.status(200).json({ ok: true });
      }

      // Feature: /myweek, /jadwalsaya
      if (lowerText.startsWith('/myweek') || lowerText.startsWith('/jadwalsaya')) {
        const rawQuery = text.split(' ').slice(1).join(' ').trim();
        if (!rawQuery) {
          await sendTelegramMessage(chatId, `📊 Silakan masukkan nama Anda.\n\nContoh:\n/myweek Hanif\n/myweek 'Fernando'`);
          return res.status(200).json({ ok: true });
        }

        try {
          const monday = getMondayOfCurrentWeek();
          const sunday = new Date(monday);
          sunday.setUTCDate(sunday.getUTCDate() + 6);

          const monISO = formatDateISO(monday);
          const sunISO = formatDateISO(sunday);

          // Fetch all schedules for the entire week from Monday to Sunday
          const allWeekSchedules = await fetchSchedulesByDateRange(monISO, sunISO);

          // Filter by employee name (case-insensitive)
          const cleanQuery = rawQuery.replace(/['"]/g, '').trim().toLowerCase();
          const thisWeekSchedules = (allWeekSchedules || []).filter(item => {
            const empName = Array.isArray(item.employees)
              ? item.employees[0]?.name
              : (item.employees?.name || '');
            return empName.toLowerCase().includes(cleanQuery);
          });

          if (!thisWeekSchedules || thisWeekSchedules.length === 0) {
            await sendTelegramMessage(chatId, `📆 Tidak ada jadwal ditemukan untuk '${rawQuery}' minggu ini (${formatDateID(monISO)} - ${formatDateID(sunISO)}).`);
          } else {
            const reply = formatScheduleListWithHeader(`📆 Jadwal Minggu Ini untuk '${rawQuery}' (${formatDateID(monISO)} - ${formatDateID(sunISO)}):`, thisWeekSchedules, false);
            await sendTelegramMessage(chatId, reply);
          }
        } catch (err) {
          console.error('Error in /myweek command:', err);
          await sendTelegramMessage(chatId, `Sorry, an error occurred while searching schedule for '${rawQuery}'.`);
        }
        return res.status(200).json({ ok: true });
      }

      // Feature 2: /project, /proyek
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

      // Feature 3: /watch, /watchlist, /pantau
      if (lowerText.startsWith('/watch') || lowerText.startsWith('/watchlist') || lowerText.startsWith('/pantau')) {
        const rawInput = text.split(' ').slice(1).join(' ').trim();

        if (lowerText === '/watchlist' || !rawInput || rawInput.toLowerCase() === 'status' || rawInput.toLowerCase() === 'my') {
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

      // Feature 5: /export, /ical, /kalender
      if (lowerText.startsWith('/export') || lowerText.startsWith('/ical') || lowerText.startsWith('/kalender')) {
        const rawQuery = text.split(' ').slice(1).join(' ').trim();
        if (!rawQuery) {
          await sendTelegramMessage(chatId, `📅 Please specify a name to export calendar.\nExample: /export Hanif or /export 'Fernando'`);
          return res.status(200).json({ ok: true });
        }

        try {
          const schedules = await fetchSchedules(rawQuery);
          if (!schedules || schedules.length === 0) {
            await sendTelegramMessage(chatId, `📅 No schedules found for '${rawQuery}' to export.`);
          } else {
            const cleanFilename = rawQuery.replace(/[^a-zA-Z0-9]/g, '_');
            const icsContent = generateIcsCalendar(rawQuery, schedules);
            const caption = `📅 File Kalender (.ics) Jadwal Proyek '${rawQuery}'.\n\nTekan file di bawah ini untuk mengimpor langsung ke Google Calendar atau Apple Calendar! 🗓️`;
            await sendTelegramDocument(chatId, `Jadwal_${cleanFilename}.ics`, icsContent, caption);
          }
        } catch (err) {
          console.error('Error in /export command:', err);
          await sendTelegramMessage(chatId, `Sorry, an error occurred while exporting calendar for '${rawQuery}'.`);
        }
        return res.status(200).json({ ok: true });
      }

      // /remind, /reminder
      if (lowerText.startsWith('/remind') || lowerText.startsWith('/reminder')) {
        const rawInput = text.split(' ').slice(1).join(' ').trim();

        if (!rawInput || rawInput.toLowerCase() === 'status' || rawInput.toLowerCase() === 'my') {
          const rawData = await redisCommand('GET', `reminder:${chatId}`);
          if (rawData) {
            const reminder = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
            const formattedDays = formatReminderDays(reminder.days);
            await sendTelegramMessage(
              chatId,
              `⏰ Active Reminder:\n\n- Nama: ${reminder.name}\n- Hari: ${formattedDays}\n- Jam: 18:00 WIB`
            );
          } else {
            await sendTelegramMessage(
              chatId,
              `❌ You have no active reminders.\n\nTo set a 18:00 WIB reminder, type:\n/remind <Nama>\n/remind <Nama> <Hari>\n\nExamples:\n- /remind Hanif\n- /remind Hanif Senin, Jumat`
            );
          }
          return res.status(200).json({ ok: true });
        }

        if (rawInput.toLowerCase() === 'off' || rawInput.toLowerCase() === 'stop' || rawInput.toLowerCase() === 'delete') {
          await redisCommand('DEL', `reminder:${chatId}`);
          await redisCommand('SREM', 'reminders_list', String(chatId));
          await sendTelegramMessage(chatId, `🛑 Your daily schedule reminder has been turned off.`);
          return res.status(200).json({ ok: true });
        }

        // Parse Name and Days
        let nameToRemind = rawInput;
        let daysToRemind = [0, 1, 2, 3, 4, 5, 6];

        const quoteMatch = rawInput.match(/^(['"][^'"]+['"])(.*)$/);
        if (quoteMatch) {
          nameToRemind = quoteMatch[1].trim();
          const daysPart = quoteMatch[2].trim();
          if (daysPart) {
            const parsedDays = parseReminderDays(daysPart);
            if (parsedDays) daysToRemind = parsedDays;
          }
        } else {
          const parts = rawInput.split(' ');
          if (parts.length > 1) {
            const possibleDaysStr = parts.slice(1).join(' ');
            const parsedDays = parseReminderDays(possibleDaysStr);
            if (parsedDays) {
              nameToRemind = parts[0].trim();
              daysToRemind = parsedDays;
            }
          }
        }

        const formattedDaysStr = formatReminderDays(daysToRemind);

        const reminderPayload = JSON.stringify({
          chatId: String(chatId),
          name: nameToRemind,
          days: daysToRemind,
          createdAt: new Date().toISOString()
        });

        await redisCommand('SET', `reminder:${chatId}`, reminderPayload);
        await redisCommand('SADD', 'reminders_list', String(chatId));

        await sendTelegramMessage(
          chatId,
          `✅ Reminder set successfully!\n\n- Nama Karyawan: ${nameToRemind}\n- Hari Reminder: ${formattedDaysStr}\n- Jam Reminder: 18:00 WIB\n\nPerintah:\n- /remind status (Cek status)\n- /remind off (Matikan reminder)`
        );
        return res.status(200).json({ ok: true });
      }

      // Default fallback for unknown slash command
      await sendTelegramMessage(chatId, `🤖 Perintah Tidak Dikenal\n\nGunakan /help atau /start untuk melihat panduan penggunaan bot secara lengkap.`);
      return res.status(200).json({ ok: true });
    }

    // Case 2: Name Query Search (Single or Multiple Names separated by comma)
    try {
      if (text.includes(',')) {
        const names = text.split(',').map(n => n.trim()).filter(n => n.length > 0);
        if (names.length > 1) {
          const combinedMsg = await fetchCombinedWatchlistSchedules(names);
          await sendTelegramMessage(chatId, combinedMsg);
          return res.status(200).json({ ok: true });
        }
      }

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
