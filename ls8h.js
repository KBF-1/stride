/* Footpath – EXPERIMENTAL train-only journeys from the unofficial Transit API (https://api.transit.ls8h.com, no key).
 * Endpoint used: GET /api/v1/plan (documented in /api/openapi.json). Scheduled timetable data only, never live.
 * The API's terms: free, unofficial, no accuracy guarantee, no excessive requests, apps should say it is unofficial.
 * Output uses the same journey shape as trains.js so the same screens show it.
 * Server pre-filter avoidModes=bus,ferry,air; every leg is checked again and any non-rail leg rejects the journey
 * (allowModes=rail is not used: it drops subways). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ls8h = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BASE = 'https://api.transit.ls8h.com/api/v1/plan';
  const RAIL = new Set(['rail', 'subway', 'tram', 'monorail', 'light_rail', 'funicular']);
  const BUS = new Set(['bus', 'coach', 'trolleybus']);
  const OFFSET = {'Asia/Tokyo': 9};   // the only zone this API serves today; other zones give text times only

  class Ls8hError extends Error { constructor(kind, message, status) { super(message); this.kind = kind; this.status = status; } }

  const clock = s => s == null ? null : `${String(Math.floor(((s % 86400) + 86400) % 86400 / 3600)).padStart(2, '0')}:${String(Math.floor(((s % 3600) + 3600) % 3600 / 60)).padStart(2, '0')}${s >= 86400 ? ' (+1 day)' : ''}`;
  function toDate(yyyymmdd, secs, tz) {
    const off = OFFSET[tz]; if (off == null || secs == null || !/^\d{8}$/.test(yyyymmdd || '')) return null;
    const ms = Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8)) - off * 3600e3 + secs * 1000;
    return new Date(ms);
  }

  // Trips the API took from ODPT carry the real ODPT ids, so they can be matched to ODPT live data exactly.
  function odptRef(l) {
    const m = /^odpt-[^:]*:odpt\.TrainTimetable:([^.]+\.[^.]+)\.([^.]+)\./.exec(l.tripId || ''); if (!m) return null;
    const st = /:(odpt\.Station:.+)$/.exec((l.from && l.from.id) || '');
    return {railway: 'odpt.Railway:' + m[1], number: m[2], station: st ? st[1] : null};
  }

  function parseJourney(j, d) {
    const tz = d.timezone || null, segs = [];
    let rejected = null;
    const legs = j.legs || [];
    // access walk (geo origin → first stop) and egress walk are given separately from the legs
    if (j.accessWalkSecs > 0) segs.push({kind: 'walk', sec: j.accessWalkSecs, meters: null});
    for (const l of legs) {
      if (l.kind === 'transit') {
        const mode = String(l.mode || 'unknown').toLowerCase();
        if (BUS.has(mode)) { rejected = rejected || {reason: 'bus', vehicle: mode.toUpperCase(), line: l.routeName || ''}; continue; }
        if (!RAIL.has(mode)) { rejected = rejected || {reason: 'not-rail', vehicle: mode.toUpperCase(), line: l.routeName || ''}; continue; }
        segs.push({kind: 'train', vehicle: mode === 'subway' ? 'SUBWAY' : mode === 'tram' ? 'TRAM' : 'RAIL', vehicleName: l.trainType || '',
          line: l.routeName || '', short: l.trainType || '', color: l.color ? '#' + String(l.color).replace(/^#/, '') : null,
          agency: '', headsign: l.headsign || '', trip: '', from: (l.from && l.from.name) || '', to: (l.to && l.to.name) || '',
          fromLL: null, toLL: null, fromId: (l.from && l.from.id) || null, toId: (l.to && l.to.id) || null, odpt: odptRef(l), dep: toDate(d.date, l.departureSecs, tz), arr: toDate(d.date, l.arrivalSecs, tz),
          depText: clock(l.departureSecs), arrText: clock(l.arrivalSecs), timeZone: tz, stops: null, headwaySec: null,
          headwayBased: !!l.headwayBased, sec: l.arrivalSecs - l.departureSecs, meters: null});
      } else {
        const sec = (l.arrivalSecs ?? 0) - (l.departureSecs ?? 0), prev = segs[segs.length - 1];
        if (prev && prev.kind === 'walk') prev.sec += sec; else segs.push({kind: 'walk', sec, meters: null});
      }
    }
    if (j.egressWalkSecs > 0) { const prev = segs[segs.length - 1]; if (prev && prev.kind === 'walk') prev.sec += j.egressWalkSecs; else segs.push({kind: 'walk', sec: j.egressWalkSecs, meters: null}); }
    const trains = segs.filter(s => s.kind === 'train');
    if (!rejected && !trains.length) rejected = {reason: 'walk-only'};
    if (rejected) return {rejected};
    segs.forEach((x, i) => {
      if (x.kind !== 'walk') return;
      const before = segs.slice(0, i).reverse().find(y => y.kind === 'train'), after = segs.slice(i + 1).find(y => y.kind === 'train');
      x.role = !before ? 'start' : !after ? 'end' : 'transfer'; x.fromName = before ? before.to : null; x.toName = after ? after.from : null;
    });
    for (let i = 1; i < trains.length; i++) trains[i].waitSec = trains[i].dep && trains[i - 1].arr ? Math.round((trains[i].dep - trains[i - 1].arr) / 1000) - (segs[segs.indexOf(trains[i]) - 1]?.kind === 'walk' ? segs[segs.indexOf(trains[i]) - 1].sec : 0) : null;
    return {segments: segs, trains: trains.length, transfers: trains.length - 1,
      walkMeters: null, walkSec: segs.filter(s => s.kind === 'walk').reduce((a, s) => a + s.sec, 0),
      firstDep: trains[0].dep, lastArr: trains[trains.length - 1].arr, timeZone: tz,
      leave: toDate(d.date, j.departureSecs, tz), arrive: toDate(d.date, j.arrivalSecs, tz),
      leaveText: clock(j.departureSecs), arriveText: clock(j.arrivalSecs),
      durationSec: j.durationSecs ?? null,
      fare: j.fare && j.fare.ticket != null ? {currencyCode: j.fare.currency || 'JPY', units: String(j.fare.ticket), ic: j.fare.ic} : null,
      headwayBased: trains.some(t => t.headwayBased), warnings: []};
  }

  function create(opts) {
    opts = opts || {};
    const doFetch = opts.fetch || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
    async function plan(from, to, when) {
      when = when || {};
      const q = new URLSearchParams({from: typeof from === 'string' ? from : `geo:${from[1].toFixed(5)},${from[0].toFixed(5)}`, to: `geo:${to[1].toFixed(5)},${to[0].toFixed(5)}`, avoidModes: 'bus,ferry,air'});
      const t = when.arriveBy || when.departAt;
      if (t) {   // the API takes service date + time in the result zone (Japan)
        const jst = new Date(new Date(t).getTime() + 9 * 3600e3);
        q.set('date', jst.toISOString().slice(0, 10).replace(/-/g, '')); q.set('time', jst.toISOString().slice(11, 16));
        q.set('type', when.arriveBy ? 'arrival' : 'departure');
      }
      let res, json = null;
      try { res = await doFetch(BASE + '?' + q); } catch (e) { throw new Ls8hError('network', 'Can’t reach the Transit API'); }
      try { json = await res.json(); } catch (e) { /* not JSON */ }
      if (!res.ok) throw new Ls8hError(res.status === 429 ? 'rate' : 'http', (json && (json.message || json.error)) || ('HTTP ' + res.status), res.status);
      if (!json || typeof json !== 'object') throw new Ls8hError('format', 'Unexpected answer from the Transit API');
      const all = (json.journeys || []).map(j => parseJourney(j, json));
      return {journeys: all.filter(j => !j.rejected), rejected: all.filter(j => j.rejected).map(j => j.rejected),
        returned: all.length, fetchedAt: new Date(), provider: 'ls8h', url: BASE + '?' + q};
    }
    return {plan};
  }
  return {create, parseJourney, clock, toDate, Ls8hError, RAIL, BUS, BASE};
});
