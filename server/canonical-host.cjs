/**
 * One address for the website: aictig.org -> www.aictig.org (301, same path).
 *
 * Apache forwards requests to localhost:3001 and puts the address the visitor
 * used in X-Forwarded-Host (or keeps it in Host with ProxyPreserveHost). Health
 * checks on 127.0.0.1 have neither, so they are never redirected.
 */
const APEX = 'aictig.org';
const TARGET = 'https://www.aictig.org';

// Requests made by a page that is already open. Redirecting these to another
// host would break tabs opened on aictig.org before the change (browsers block
// them as cross-site), and none of them are pages.
const NOT_PAGES = /^\/(api|wp-graphql|assets|data|content|m|\.well-known)(\/|$)/;

function requestHost(req) {
  // Apache adds its value last; anything before it came from the visitor.
  const forwarded = String(req.headers['x-forwarded-host'] || '').split(',').pop().trim();
  return (forwarded || req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
}

function canonicalHost(req, res, next) {
  if (requestHost(req) !== APEX) return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (NOT_PAGES.test(req.path) || !req.originalUrl.startsWith('/')) return next();
  return res.redirect(301, TARGET + req.originalUrl);
}

module.exports = { canonicalHost };
