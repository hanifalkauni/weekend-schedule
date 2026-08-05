/**
 * Date Calculation and Indonesian Localization Helpers
 */

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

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

module.exports = {
  getWibDate,
  getMondayOfCurrentWeek,
  getSundayFourWeeksAhead,
  formatDateISO,
  formatDateID
};
