/* Footpath API server. Holds the API keys as environment variables and calls ODPT and Google for the app,
 * so no key ever reaches the browser, the iPhone app or this repository.
 *
 *   GET  /health                      which keys are set (true/false only, never the keys)
 *   GET  /odpt/<type>?…[&base=challenge]   allow-listed ODPT API v4 rail data
 *   POST /google/transit              train-only transit request; the server builds it, buses are never requested
 *
 * Environment: ODPT_KEY, ODPT_CHALLENGE_KEY (optional), GOOGLE_ROUTES_KEY (optional), ALLOWED_ORIGINS.
 * Runs on Cloudflare Workers; server/node.mjs runs the same code on Node.
 */
const ODPT = {standard: 'https://api.odpt.org/api/v4/', challenge: 'https://api-challenge.odpt.org/api/v4/'};
const GOOGLE = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const GOOGLE_FIELDS = ['routes.duration', 'routes.distanceMeters', 'routes.polyline.encodedPolyline',
  'routes.legs.steps.travelMode', 'routes.legs.steps.staticDuration', 'routes.legs.steps.distanceMeters',
  'routes.legs.steps.startLocation', 'routes.legs.steps.endLocation', 'routes.legs.steps.transitDetails',
  'routes.travelAdvisory.transitFare', 'routes.warnings'].join(',');

// Rail data only: [allowed parameters, seconds an answer may be reused]. Bus types are deliberately absent.
const TYPES = {
  'places/odpt:Station': [['lat', 'lon', 'radius'], 3600],
  'odpt:Operator': [[], 86400],
  'odpt:Railway': [['odpt:operator'], 86400],
  'odpt:Station': [['odpt:railway'], 86400],
  'odpt:TrainType': [['odpt:operator'], 86400],
  'odpt:RailDirection': [[], 86400],
  'odpt:StationTimetable': [['odpt:station'], 3600],
  'odpt:TrainInformation': [['odpt:operator'], 20],
  'odpt:Train': [['odpt:railway'], 10]
};
const memory = new Map();       // short-lived answers, to stay well inside ODPT's limits

const origins = env => (env.ALLOWED_ORIGINS || 'https://kbf-1.github.io').split(',').map(s => s.trim()).filter(Boolean);
const inRange = (v, max) => typeof v === 'number' && isFinite(v) && Math.abs(v) <= max;
const point = p => Array.isArray(p) && inRange(p[0], 180) && inRange(p[1], 90) ? {location: {latLng: {latitude: p[1], longitude: p[0]}}} : null;

export async function handle(request, env, doFetch = fetch) {
  const url = new URL(request.url), origin = request.headers.get('Origin'), ok = origin && origins(env).includes(origin);
  const headers = {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff',
    ...(ok ? {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400'} : {})};
  const send = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {status, headers});
  const fail = (status, error) => send(status, {error});

  if (request.method === 'OPTIONS') return new Response(null, {status: ok ? 204 : 403, headers});
  if (url.pathname === '/health' && request.method === 'GET')
    return send(200, {service: 'footpath', odpt: !!env.ODPT_KEY, odptChallenge: !!env.ODPT_CHALLENGE_KEY, google: !!env.GOOGLE_ROUTES_KEY});
  if (!ok) return fail(403, 'origin_not_allowed');

  const google = url.pathname === '/google/transit';
  const limiter = google ? env.GOOGLE_LIMITER : env.LIMITER;
  if (limiter && !(await limiter.limit({key: request.headers.get('CF-Connecting-IP') || 'unknown'})).success) return fail(429, 'rate_limited');

  // Upstream bodies are never forwarded on failure and the upstream URL (which contains the key) is never logged.
  const call = async (target, init) => {
    try { return await doFetch(target, {...init, signal: AbortSignal.timeout(12000)}); } catch { return null; }
  };

  if (google) {
    if (request.method !== 'POST') return fail(405, 'method_not_allowed');
    if (!env.GOOGLE_ROUTES_KEY) return fail(503, 'not_configured');
    let q; try { q = await request.json(); } catch { return fail(400, 'bad_request'); }
    const from = point(q?.from), to = point(q?.to);
    if (!from || !to) return fail(400, 'bad_request');
    const body = {origin: from, destination: to, travelMode: 'TRANSIT', computeAlternativeRoutes: true, units: 'METRIC', languageCode: 'en',
      transitPreferences: {allowedTravelModes: ['TRAIN', 'SUBWAY', 'LIGHT_RAIL'], ...(q.lessWalking === true ? {routingPreference: 'LESS_WALKING'} : {})}};
    const t = q.arriveBy || q.departAt;
    if (t) { const d = new Date(t); if (isNaN(d)) return fail(400, 'bad_request'); body[q.arriveBy ? 'arrivalTime' : 'departureTime'] = d.toISOString(); }
    const r = await call(GOOGLE, {method: 'POST', body: JSON.stringify(body),
      headers: {'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_ROUTES_KEY, 'X-Goog-FieldMask': GOOGLE_FIELDS}});
    if (!r) return fail(504, 'upstream_unreachable');
    const text = await r.text();
    if (r.ok) return send(200, text);
    if (/API_KEY_INVALID/.test(text) || r.status === 401) return fail(502, 'upstream_auth');
    return fail(r.status === 429 ? 429 : 502, r.status === 403 ? 'upstream_denied' : r.status === 429 ? 'rate_limited' : 'upstream_error');
  }

  if (url.pathname.startsWith('/odpt/')) {
    if (request.method !== 'GET') return fail(405, 'method_not_allowed');
    let type; try { type = decodeURIComponent(url.pathname.slice(6)); } catch { return fail(400, 'bad_request'); }
    if (!Object.hasOwn(TYPES, type)) return fail(404, 'unknown_type');
    const [allowed, ttl] = TYPES[type], base = url.searchParams.get('base') === 'challenge' ? 'challenge' : 'standard';
    const key = base === 'challenge' ? env.ODPT_CHALLENGE_KEY : env.ODPT_KEY;
    if (!key) return fail(503, 'not_configured');
    const params = [];
    for (const name of allowed) {      // every parameter is required, so nobody can pull whole datasets through this server
      const v = url.searchParams.get(name);
      if (!v || !/^[\w.:-]{1,160}$/.test(v)) return fail(400, 'bad_request');
      if (name === 'radius' && !(+v > 0 && +v <= 4000)) return fail(400, 'bad_request');
      params.push(`${name}=${encodeURIComponent(v)}`);
    }
    const id = `${base}/${type}?${params.join('&')}`, hit = memory.get(id);
    if (hit && Date.now() - hit.t < ttl * 1000) return send(200, hit.text);
    const r = await call(`${ODPT[base]}${type}?${[...params, 'acl:consumerKey=' + encodeURIComponent(key)].join('&')}`, {});
    if (!r) return fail(504, 'upstream_unreachable');
    if (r.status === 401 || r.status === 403) return fail(502, 'upstream_auth');
    if (r.status === 429) return fail(429, 'rate_limited');
    if (!r.ok) return fail(502, r.status === 404 ? 'upstream_not_found' : 'upstream_error');
    const text = await r.text();
    if (memory.size >= 300) memory.delete(memory.keys().next().value);
    memory.set(id, {t: Date.now(), text});
    return send(200, text);
  }
  return fail(404, 'not_found');
}
export const clearMemory = () => memory.clear();
export default {fetch: (request, env) => handle(request, env)};
