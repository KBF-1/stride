/* Footpath – train-only journey planner on the Google Routes API, called through the Footpath API server (server/).
 * Works in the browser (window.Trains) and in Node (module.exports) for tests.
 * Google treats allowedTravelModes only as a preference and may still return buses, so every
 * returned route is checked step by step: any route with a bus (or any other non-rail vehicle)
 * is rejected. Times are Google's scheduled transit times; nothing here is invented or estimated
 * except "leave"/"arrive" for the walk before the first and after the last train, which use
 * Google's own walking durations and are labelled as such by the UI.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Trains = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Rail vehicles we accept. Everything else is rejected.
  const RAIL = new Set(['RAIL', 'HEAVY_RAIL', 'COMMUTER_TRAIN', 'HIGH_SPEED_TRAIN', 'LONG_DISTANCE_TRAIN',
    'SUBWAY', 'METRO_RAIL', 'MONORAIL', 'TRAM', 'FUNICULAR']);
  const BUS = new Set(['BUS', 'INTERCITY_BUS', 'TROLLEYBUS', 'SHARE_TAXI']);

  class TrainsError extends Error {
    constructor(kind, message, status) { super(message); this.kind = kind; this.status = status; }
  }

  const secs = d => { const n = parseFloat(String(d || '').replace(/s$/, '')); return isFinite(n) ? n : null; };
  const date = s => { if (!s) return null; const d = new Date(s); return isNaN(d) ? null : d; };
  const ll = loc => loc && loc.latLng && isFinite(loc.latLng.longitude) ? [loc.latLng.longitude, loc.latLng.latitude] : null;

  /** Turns one Google route into a journey, or a rejection with the reason. */
  function parseRoute(route) {
    const steps = (route.legs || []).flatMap(l => l.steps || []);
    const segments = [];
    let rejected = null;
    for (const s of steps) {
      const td = s.transitDetails;
      if (td || s.travelMode === 'TRANSIT') {
        const line = (td && td.transitLine) || {}, v = line.vehicle || {}, type = v.type || 'UNKNOWN';
        if (BUS.has(type)) { rejected = rejected || {reason: 'bus', vehicle: type, line: line.nameShort || line.name || ''}; continue; }
        if (!RAIL.has(type)) { rejected = rejected || {reason: 'not-rail', vehicle: type, line: line.nameShort || line.name || ''}; continue; }
        const sd = (td && td.stopDetails) || {}, lv = (td && td.localizedValues) || {};
        segments.push({
          kind: 'train', vehicle: type, vehicleName: (v.name && v.name.text) || '',
          line: line.name || '', short: line.nameShort || '', color: line.color || null, textColor: line.textColor || null,
          agency: ((line.agencies || [])[0] || {}).name || '',
          headsign: (td && td.headsign) || '', trip: (td && td.tripShortText) || '',
          from: (sd.departureStop && sd.departureStop.name) || '', to: (sd.arrivalStop && sd.arrivalStop.name) || '',
          fromLL: ll(sd.departureStop && sd.departureStop.location), toLL: ll(sd.arrivalStop && sd.arrivalStop.location),
          dep: date(sd.departureTime), arr: date(sd.arrivalTime),
          depText: (lv.departureTime && lv.departureTime.time && lv.departureTime.time.text) || null,
          arrText: (lv.arrivalTime && lv.arrivalTime.time && lv.arrivalTime.time.text) || null,
          timeZone: (lv.departureTime && lv.departureTime.timeZone) || (lv.arrivalTime && lv.arrivalTime.timeZone) || null,
          stops: td && Number.isFinite(td.stopCount) ? td.stopCount : null,
          headwaySec: secs(td && td.headway),
          sec: secs(s.staticDuration), meters: Number.isFinite(s.distanceMeters) ? s.distanceMeters : null
        });
      } else {
        // walking: merge consecutive walking steps into one segment
        const prev = segments[segments.length - 1];
        const sec = secs(s.staticDuration) || 0, m = s.distanceMeters || 0;
        if (prev && prev.kind === 'walk') { prev.sec += sec; prev.meters += m; prev.toLL = ll(s.endLocation) || prev.toLL; }
        else segments.push({kind: 'walk', sec, meters: m, fromLL: ll(s.startLocation), toLL: ll(s.endLocation)});
      }
    }
    const trains = segments.filter(x => x.kind === 'train');
    if (!rejected && !trains.length) rejected = {reason: 'walk-only'};
    if (rejected) return {rejected};

    // name the walks: from origin / transfer between stations / to destination
    segments.forEach((x, i) => {
      if (x.kind !== 'walk') return;
      const before = segments.slice(0, i).reverse().find(y => y.kind === 'train');
      const after = segments.slice(i + 1).find(y => y.kind === 'train');
      x.role = !before ? 'start' : !after ? 'end' : 'transfer';
      x.fromName = before ? before.to : null; x.toName = after ? after.from : null;
    });
    const first = trains[0], last = trains[trains.length - 1];
    const walkBefore = segments[0].kind === 'walk' ? segments[0].sec : 0;
    const walkAfter = segments[segments.length - 1].kind === 'walk' ? segments[segments.length - 1].sec : 0;
    // waits at transfers, only where Google gives both times
    for (let i = 1; i < trains.length; i++) {
      const a = trains[i - 1], b = trains[i];
      b.waitSec = a.arr && b.dep ? Math.round((b.dep - a.arr) / 1000) : null;
    }
    return {
      segments, trains: trains.length, transfers: trains.length - 1,
      walkMeters: segments.filter(x => x.kind === 'walk').reduce((a, x) => a + x.meters, 0),
      firstDep: first.dep, lastArr: last.arr, timeZone: first.timeZone || last.timeZone,
      leave: first.dep ? new Date(first.dep - walkBefore * 1000) : null,       // first train minus Google's walking time
      arrive: last.arr ? new Date(+last.arr + walkAfter * 1000) : null,        // last train plus Google's walking time
      durationSec: secs(route.duration), distanceMeters: route.distanceMeters || null,
      fare: route.travelAdvisory && route.travelAdvisory.transitFare || null,
      polyline: route.polyline && route.polyline.encodedPolyline || null,
      warnings: route.warnings || []
    };
  }

  /** Missed-train recovery: journeys whose first train leaves after the missed one, earliest arrival first.
   *  Journeys without a departure time are dropped, because they can't be shown to be later. Works for every provider. */
  function nextAfter(journeys, missedDep) {
    return journeys.filter(j => j.firstDep && j.firstDep > missedDep)
      .sort((a, b) => (a.arrive || a.lastArr || Infinity) - (b.arrive || b.lastArr || Infinity) || a.firstDep - b.firstDep);
  }

  function create(opts) {
    opts = opts || {};
    if (!opts.server) throw new TrainsError('noserver', 'No Footpath API server set');
    const doFetch = opts.fetch || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
    const timeoutMs = opts.timeoutMs || 20000, endpoint = String(opts.server).replace(/\/+$/, '') + '/google/transit';

    // The server holds the Google key and builds the Routes API request (trains, subways and light rail only).
    async function ask(body) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
      let res;
      try { res = await doFetch(endpoint, {method: 'POST', signal: ctl.signal, body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}}); }
      catch (e) { throw new TrainsError('network', 'Can’t reach the Footpath server'); }
      finally { clearTimeout(t); }
      let json = null; try { json = await res.json(); } catch (e) { /* non-JSON */ }
      if (!res.ok) {
        const code = json && json.error;
        const kind = code === 'not_configured' ? 'nokey' : code === 'upstream_auth' ? 'auth' : code === 'upstream_denied' ? 'denied'
          : code === 'origin_not_allowed' ? 'origin' : res.status === 429 ? 'rate' : 'http';
        throw new TrainsError(kind, code || 'HTTP ' + res.status, res.status);
      }
      if (!json || typeof json !== 'object') throw new TrainsError('format', 'Unexpected answer from Google');
      return json;
    }

    /** from/to: [lon, lat]. when: {departAt?: Date, arriveBy?: Date, lessWalking?}. */
    async function plan(from, to, when) {
      when = when || {};
      const json = await ask({from, to, lessWalking: !!when.lessWalking,
        ...(when.arriveBy ? {arriveBy: new Date(when.arriveBy).toISOString()} : when.departAt ? {departAt: new Date(when.departAt).toISOString()} : {})});
      const all = (json.routes || []).map(parseRoute);
      const journeys = all.filter(j => !j.rejected);
      const rejected = all.filter(j => j.rejected).map(j => j.rejected);
      journeys.sort((a, b) => (a.arrive || a.lastArr || Infinity) - (b.arrive || b.lastArr || Infinity));
      return {journeys, rejected, returned: all.length, fetchedAt: new Date()};
    }

    return {plan};
  }

  return {create, parseRoute, TrainsError, nextAfter, RAIL, BUS};
});
