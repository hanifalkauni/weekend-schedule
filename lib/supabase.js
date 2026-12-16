/**
 * Supabase PostgREST Data Access Layer
 */

const { getWibDate, getSundayFourWeeksAhead, formatDateISO } = require('./dates');

async function fetchSchedules(userQuery = '') {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseApiKey = process.env.SUPABASE_API_KEY;
  const supabaseAuth = process.env.SUPABASE_AUTHORIZATION_KEY || (supabaseApiKey ? `Bearer ${supabaseApiKey}` : '');

  if (!supabaseUrl || !supabaseApiKey) {
    throw new Error('Supabase environment variables (SUPABASE_URL, SUPABASE_API_KEY) are missing.');
  }

  const today = getWibDate();
  const sundayFourWeeks = getSundayFourWeeksAhead(today);

  const startDate = formatDateISO(today);
  const endDate = formatDateISO(sundayFourWeeks);

  const selectParam = encodeURIComponent('date,employee_nik,project_name,employees!inner(name)');

  let nameFilter = '';
  if (userQuery && userQuery.trim() !== 'all' && userQuery.trim() !== 'a') {
    const cleanRaw = userQuery.trim();
    const isExactMatch = cleanRaw.length >= 2 && (
      (cleanRaw.startsWith("'") && cleanRaw.endsWith("'")) ||
      (cleanRaw.startsWith('"') && cleanRaw.endsWith('"'))
    );

    const cleanQuery = isExactMatch ? cleanRaw.slice(1, -1).trim() : cleanRaw;
    const ilikePattern = isExactMatch ? cleanQuery : `*${cleanQuery}*`;
    nameFilter = `&employees.name=ilike.${encodeURIComponent(ilikePattern)}`;
  }

  const queryUrl = `${supabaseUrl}/rest/v1/schedules?select=${selectParam}&date=gte.${startDate}&date=lte.${endDate}${nameFilter}&order=date.asc`;

  console.log(`Fetching Supabase schedules with URL: ${queryUrl}`);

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

  const today = getWibDate();
  const sundayFourWeeks = getSundayFourWeeksAhead(today);

  const startDate = formatDateISO(today);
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

async function fetchEmployeesByName(userQuery = '') {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseApiKey = process.env.SUPABASE_API_KEY;
  const supabaseAuth = process.env.SUPABASE_AUTHORIZATION_KEY || (supabaseApiKey ? `Bearer ${supabaseApiKey}` : '');

  if (!supabaseUrl || !supabaseApiKey) {
    throw new Error('Supabase environment variables (SUPABASE_URL, SUPABASE_API_KEY) are missing.');
  }

  const cleanRaw = typeof userQuery === 'string' ? userQuery.trim() : '';
  if (!cleanRaw || cleanRaw.toLowerCase() === 'all' || cleanRaw.toLowerCase() === 'a') {
    return [];
  }

  const isExactMatch = cleanRaw.length >= 2 && (
    (cleanRaw.startsWith("'") && cleanRaw.endsWith("'")) ||
    (cleanRaw.startsWith('"') && cleanRaw.endsWith('"'))
  );

  const cleanQuery = isExactMatch ? cleanRaw.slice(1, -1).trim() : cleanRaw;
  if (!cleanQuery) {
    return [];
  }

  const ilikePattern = isExactMatch ? cleanQuery : `*${cleanQuery}*`;
  const selectParam = encodeURIComponent('name,job_title');
  const queryUrl = `${supabaseUrl}/rest/v1/employees?select=${selectParam}&name=ilike.${encodeURIComponent(ilikePattern)}`;

  console.log(`Fetching Supabase employees with URL: ${queryUrl}`);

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
  fetchSchedulesByDateRange,
  fetchEmployeesByName
};
