/**
 * Date Calculation and Indonesian Localization Helpers
 */

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DAY_MAP = {
  'minggu': 0, 'sun': 0, 'sunday': 0,
  'senin': 1, 'mon': 1, 'monday': 1,
  'selasa': 2, 'tue': 2, 'tuesday': 2,
  'rabu': 3, 'wed': 3, 'wednesday': 3,
  'kamis': 4, 'thu': 4, 'thursday': 4,
  'jumat': 5, 'fri': 5, 'friday': 5,
  'sabtu': 6, 'sat': 6, 'saturday': 6
};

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

  const dayName = DAYS_ID[date.getUTCDay()];
  const dayNum = date.getUTCDate();
  const monthName = MONTHS_ID[date.getUTCMonth()];
  const year = date.getUTCFullYear();

  return `${dayName}, ${dayNum} ${monthName} ${year}`;
}

function parseReminderDays(inputStr) {
  if (!inputStr || !inputStr.trim()) {
    return [0, 1, 2, 3, 4, 5, 6]; // Default: Every day
  }

  const lower = inputStr.toLowerCase().trim();

  if (lower.includes('weekdays') || lower.includes('kerja')) {
    return [1, 2, 3, 4, 5];
  }

  if (lower.includes('weekend') || lower.includes('akhirpekan')) {
    return [6, 0];
  }

  if (lower.includes('everyday') || lower.includes('seetiaphari') || lower.includes('setiap hari')) {
    return [0, 1, 2, 3, 4, 5, 6];
  }

  const tokens = lower.split(/[\s,]+/).filter(Boolean);
  const matchedDays = new Set();

  for (const token of tokens) {
    if (DAY_MAP[token] !== undefined) {
      matchedDays.add(DAY_MAP[token]);
    }
  }

  if (matchedDays.size === 0) {
    return null; // Invalid day specification
  }

  return Array.from(matchedDays).sort((a, b) => a - b);
}

function formatReminderDays(daysArray) {
  if (!daysArray || !Array.isArray(daysArray) || daysArray.length === 0 || daysArray.length === 7) {
    return 'Setiap Hari';
  }

  const isWeekdays = daysArray.length === 5 && [1, 2, 3, 4, 5].every((val, index) => val === daysArray[index]);
  if (isWeekdays) return 'Hari Kerja (Senin - Jumat)';

  const isWeekend = daysArray.length === 2 && daysArray.includes(0) && daysArray.includes(6);
  if (isWeekend) return 'Weekend (Sabtu & Minggu)';

  return daysArray.map(d => DAYS_ID[d]).join(', ');
}

module.exports = {
  DAYS_ID,
  getWibDate,
  getMondayOfCurrentWeek,
  getSundayFourWeeksAhead,
  formatDateISO,
  formatDateID,
  parseReminderDays,
  formatReminderDays
};
