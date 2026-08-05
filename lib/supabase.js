/**
 * Supabase PostgREST Data Access Layer
 */

const { getMondayOfCurrentWeek, getSundayFourWeeksAhead, formatDateISO } = require('./dates');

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

module.exports = {
  fetchSchedules,
  fetchSchedulesByProject,
  fetchSchedulesByDateRange
};
