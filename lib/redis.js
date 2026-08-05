/**
 * Upstash Redis / Vercel KV REST API Client Helper
 */

async function redisCommand(command, ...args) {
  const url = process.env.STORAGE_REST_API_URL ||
              process.env.UPSTASH_REDIS_REST_URL ||
              process.env.KV_REST_API_URL;

  const token = process.env.STORAGE_REST_API_TOKEN ||
                process.env.UPSTASH_REDIS_REST_TOKEN ||
                process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    console.error('KV / Upstash Redis environment variables are missing.');
    return null;
  }

  const endpoint = url.endsWith('/') ? url : `${url}/`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([command, ...args])
  });

  if (!response.ok) {
    const err = await response.text();
    console.error(`Upstash Redis Error [${response.status}]:`, err);
    return null;
  }

  const data = await response.json();
  return data.result;
}

module.exports = { redisCommand };
