/**
 * Telegram Mini App Backend API Endpoint
 * GET /api/schedules?q=Hanif&type=name&filter=today
 */

const { polyfillResponse } = require('../lib/http');
const { getWibDate, formatDateISO, getMondayOfCurrentWeek } = require('../lib/dates');
const { fetchSchedules, fetchSchedulesByProject, fetchSchedulesByDateRange } = require('../lib/supabase');

async function handler(req, res) {
  polyfillResponse(res);

  // Set CORS headers for Telegram Mini App client requests
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Token, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const host = req.headers.host || 'localhost';
    const reqUrl = req.url || '/api/schedules';
    const urlObj = new URL(reqUrl, `http://${host}`);

    // Verify API Secret Token if API_SECRET_TOKEN environment variable is set
    const apiSecretToken = process.env.API_SECRET_TOKEN;
    if (apiSecretToken) {
      const providedToken = req.headers['x-api-token'] ||
                            urlObj.searchParams.get('token') ||
                            (req.headers['authorization'] ? req.headers['authorization'].replace(/^Bearer\s+/i, '') : '');

      if (providedToken !== apiSecretToken) {
        console.warn('Unauthorized API request: Invalid API Secret Token');
        return res.status(401).json({ ok: false, error: 'Unauthorized: Invalid API Secret Token' });
      }
    }

    const q = urlObj.searchParams.get('q') || req.query?.q || '';
    const type = urlObj.searchParams.get('type') || req.query?.type || '';
    const filter = urlObj.searchParams.get('filter') || req.query?.filter || 'all';

    if (filter === 'today') {
      const todayISO = formatDateISO(getWibDate());
      const data = await fetchSchedulesByDateRange(todayISO);
      return res.status(200).json({ ok: true, data });
    }

    if (filter === 'tomorrow') {
      const tomWib = getWibDate();
      tomWib.setUTCDate(tomWib.getUTCDate() + 1);
      const tomISO = formatDateISO(tomWib);
      const data = await fetchSchedulesByDateRange(tomISO);
      return res.status(200).json({ ok: true, data });
    }

    if (filter === 'weekend') {
      const monday = getMondayOfCurrentWeek();
      const sat = new Date(monday); sat.setUTCDate(sat.getUTCDate() + 5);
      const sun = new Date(monday); sun.setUTCDate(sun.getUTCDate() + 6);
      const data = await fetchSchedulesByDateRange(formatDateISO(sat), formatDateISO(sun));
      return res.status(200).json({ ok: true, data });
    }

    if (filter === 'thisweek') {
      const monday = getMondayOfCurrentWeek();
      const sun = new Date(monday); sun.setUTCDate(sun.getUTCDate() + 6);
      const data = await fetchSchedulesByDateRange(formatDateISO(monday), formatDateISO(sun));
      return res.status(200).json({ ok: true, data });
    }

    if (type === 'project' && q) {
      const data = await fetchSchedulesByProject(q);
      return res.status(200).json({ ok: true, data });
    }

    const searchQuery = q ? q.trim() : '';
    const data = await fetchSchedules(searchQuery);
    return res.status(200).json({ ok: true, data });
  } catch (err) {
    console.error('Error in /api/schedules:', err);
    return res.status(500).json({ ok: false, error: err.message || String(err), details: String(err.stack || '') });
  }
}

module.exports = handler;
module.exports.default = handler;
