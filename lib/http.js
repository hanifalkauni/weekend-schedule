/**
 * Response polyfill helper for Vercel Serverless Functions
 * @param {import('http').ServerResponse} res 
 */
function polyfillResponse(res) {
  if (typeof res.status !== 'function') {
    res.status = function (code) {
      this.statusCode = code;
      return this;
    };
  }
  if (typeof res.json !== 'function') {
    res.json = function (data) {
      this.setHeader('Content-Type', 'application/json');
      this.end(JSON.stringify(data));
      return this;
    };
  }
  if (typeof res.send !== 'function') {
    res.send = function (data) {
      if (typeof data === 'object') {
        this.setHeader('Content-Type', 'application/json');
        this.end(JSON.stringify(data));
      } else {
        this.setHeader('Content-Type', 'text/plain; charset=utf-8');
        this.end(String(data));
      }
      return this;
    };
  }
  return res;
}

module.exports = { polyfillResponse };
