/* Footpath – ODPT (Open Data for Public Transportation, Japan) client.
 *
 * Talks to the official ODPT API v4 (https://developer.odpt.org/) through the Footpath API server (server/),
 * which holds the access token. ODPT's rules require the token to stay undisclosed, so it is never in the client.
 * Nothing here invents data: every value shown comes from an ODPT response, and each result says
 * whether it is a published timetable (scheduled) or a live feed, with the time the provider stamped on it.
 *
 * Works in the browser (window.ODPT) and in Node (module.exports) so it can be unit-tested.
 */
(function (root) {
  'use strict';

  const LIVE_MAX_AGE = 5 * 60e3;   // used only when ODPT gives no dct:valid
  const DAY = 864e5;

  class OdptError extends Error {
    constructor(kind, message, status) { super(message); this.kind = kind; this.status = status; }
  }

  // --- small helpers -------------------------------------------------------------------------
  // Last segment of an ODPT id, e.g. "odpt.Station:TokyoMetro.Ginza.Shibuya" -> "Shibuya".
  // Used only as a label of last resort when a title is missing (it is part of the real id).
  const idTail = id => String(id || '').split(/[:.]/).pop().replace(/([a-z])([A-Z])/g, '$1 $2');
  const operatorOf = id => { const m = String(id || '').match(/^odpt\.[A-Za-z]+:([^.]+)/); return m ? 'odpt.Operator:' + m[1] : null; };
  // Titles: the spec uses odpt:<thing>Title ({ja,en}); some clients/feeds use odpt:operatorTitle. Fall back to dc:title (Japanese).
  function title(o, field) {
    const t = o?.[field] || o?.['odpt:operatorTitle'] || null;
    const ja = (t && t.ja) || o?.['dc:title'] || null;
    const en = (t && t.en) || null;
    return {ja: ja || en || idTail(o?.['owl:sameAs']), en: en || null};
  }

  // Japan Standard Time parts for a Date, independent of the phone's time zone.
  function jstParts(d) {
    const p = new Intl.DateTimeFormat('en-US', {timeZone: 'Asia/Tokyo', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short'})
      .formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
    const hour = +p.hour % 24;
    return {y: +p.year, mo: +p.month, d: +p.day, hour, min: +p.minute, weekday: p.weekday};
  }
  // Railway "service day" runs until ~03:00, so a 00:20 train belongs to the previous day's timetable.
  function serviceDay(now) {
    const p = jstParts(now);
    const late = p.hour < 3;
    const wd = late ? jstParts(new Date(now - DAY)).weekday : p.weekday;
    return {weekday: wd, minutes: (late ? 24 * 60 : 0) + p.hour * 60 + p.min};
  }
  // Which calendar ids to use. National holidays use the holiday timetable, but ODPT has no reliable
  // public-holiday list, so the caller passes holiday=true when the user says today is a holiday.
  function calendarsFor(now, holiday) {
    const {weekday} = serviceDay(now);
    if (holiday || weekday === 'Sun') return {label: 'Sunday/holiday', ids: ['odpt.Calendar:Holiday', 'odpt.Calendar:SaturdayHoliday', 'odpt.Calendar:Sunday']};
    if (weekday === 'Sat') return {label: 'Saturday', ids: ['odpt.Calendar:Saturday', 'odpt.Calendar:SaturdayHoliday']};
    return {label: 'Weekday', ids: ['odpt.Calendar:Weekday']};
  }
  // "05:07" -> minutes of the service day (times before 03:00 count as after midnight).
  function timeToMin(t) {
    const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return null;
    let v = +m[1] * 60 + +m[2]; if (+m[1] < 3) v += 24 * 60; return v;
  }

  // --- client --------------------------------------------------------------------------------
  function create(opts) {
    const o = Object.assign({base: 'standard', timeoutMs: 12000, now: () => new Date()}, opts);
    const fetchImpl = o.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    const store = o.storage || null;                // localStorage-like, used for the static-data cache
    if (!o.server) throw new OdptError('noserver', 'No Footpath API server set');
    const baseUrl = String(o.server).replace(/\/+$/, '') + '/odpt/';
    // ODPT guideline 2.1.2: data past dct:valid must not be used, nor out-of-date live data shown.
    const fresh = t => { const now = +o.now(), v = Date.parse(t.valid), d = Date.parse(t.date); return isFinite(v) ? v >= now : isFinite(d) && now - d <= LIVE_MAX_AGE; };

    async function query(type, params = {}) {
      const qs = Object.entries(params).filter(([, v]) => v != null && v !== '')
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
      if (o.base === 'challenge') qs.push('base=challenge');
      const url = `${baseUrl}${type}${qs.length ? '?' + qs.join('&') : ''}`;
      let r;
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctl && setTimeout(() => ctl.abort(), o.timeoutMs);
      try { r = await fetchImpl(url, ctl ? {signal: ctl.signal} : {}); }
      catch (e) { throw new OdptError('network', 'Could not reach the Footpath server (' + (e.name === 'AbortError' ? 'timed out' : 'network error') + ')'); }
      finally { if (timer) clearTimeout(timer); }
      if (!r.ok) {
        let code = ''; try { code = (await r.json()).error || ''; } catch {}
        if (code === 'not_configured') throw new OdptError('nokey', 'The ODPT key isn’t set on the server yet', r.status);
        if (code === 'upstream_auth') throw new OdptError('auth', 'ODPT refused the server’s key', r.status);
        if (code === 'origin_not_allowed') throw new OdptError('origin', 'The server doesn’t allow this site', r.status);
        if (code === 'upstream_unreachable') throw new OdptError('http', 'ODPT isn’t answering right now', r.status);
        if (r.status === 429) throw new OdptError('rate', 'Too many requests – try again shortly', 429);
      }
      if (!r.ok) throw new OdptError('http', 'ODPT error HTTP ' + r.status, r.status);
      let j; try { j = await r.json(); } catch { throw new OdptError('format', 'ODPT sent something that is not JSON'); }
      if (!Array.isArray(j)) throw new OdptError('format', 'Unexpected ODPT response');
      return j;
    }

    // static data (railways, train types, timetables) is cached on the device with the time it was fetched
    async function cached(key, maxAge, fn) {
      const k = 'odpt:' + key;
      let hit = null;
      try { hit = store && JSON.parse(store.getItem(k) || 'null'); } catch {}
      if (hit && o.now() - hit.t < maxAge) return {data: hit.data, fetchedAt: hit.t, fromCache: true};
      try {
        const data = await fn();
        try { store?.setItem(k, JSON.stringify({t: +o.now(), data})); } catch {}
        return {data, fetchedAt: +o.now(), fromCache: false};
      } catch (e) {
        if (hit) return {data: hit.data, fetchedAt: hit.t, fromCache: true, stale: true, error: e};   // offline: saved copy, clearly marked
        throw e;
      }
    }

    // Stations near a point (ODPT places API). Each ODPT station is one line at one station.
    async function nearbyStations(lat, lon, radius = 800) {
      const raw = await query('places/odpt:Station', {lat: lat.toFixed(6), lon: lon.toFixed(6), radius});
      return raw.map(s => ({
        id: s['owl:sameAs'], title: title(s, 'odpt:stationTitle'), code: s['odpt:stationCode'] || null,
        railway: s['odpt:railway'], operator: s['odpt:operator'] || operatorOf(s['owl:sameAs']),
        lat: +s['geo:lat'], lon: +s['geo:long'],
        timetables: s['odpt:stationTimetable'] || [], connecting: s['odpt:connectingRailway'] || []
      })).filter(s => s.id && isFinite(s.lat) && isFinite(s.lon));
    }

    const railways = operator => cached('rw:' + operator, 7 * DAY, async () =>
      (await query('odpt:Railway', {'odpt:operator': operator})).map(r => ({
        id: r['owl:sameAs'], title: title(r, 'odpt:railwayTitle'), code: r['odpt:lineCode'] || null,
        color: /^#[0-9a-f]{6}$/i.test(r['odpt:color'] || '') ? r['odpt:color'] : null,
        stations: (r['odpt:stationOrder'] || []).map(x => ({id: x['odpt:station'], index: x['odpt:index'], title: title(x, 'odpt:stationTitle')}))
      })));
    // Names and positions of one line's stations. Some operators publish no positions: then lat/lon are null.
    const lineStations = railway => cached('ls:' + railway, 30 * DAY, async () =>
      (await query('odpt:Station', {'odpt:railway': railway})).map(s => ({id: s['owl:sameAs'], title: title(s, 'odpt:stationTitle'),
        lat: typeof s['geo:lat'] === 'number' ? s['geo:lat'] : null, lon: typeof s['geo:long'] === 'number' ? s['geo:long'] : null})));
    const trainTypes = operator => cached('tt:' + operator, 7 * DAY, async () =>
      (await query('odpt:TrainType', {'odpt:operator': operator})).map(t => ({id: t['owl:sameAs'], title: title(t, 'odpt:trainTypeTitle')})));
    const railDirections = () => cached('rd', 30 * DAY, async () =>
      (await query('odpt:RailDirection')).map(t => ({id: t['owl:sameAs'], title: title(t, 'odpt:railDirectionTitle')})));
    const stationTimetables = station => cached('st:' + station, DAY, () => query('odpt:StationTimetable', {'odpt:station': station}));

    // live feeds: never cached as if live; callers get the provider's own timestamp
    async function trainInformation(operator) {
      const raw = await query('odpt:TrainInformation', {'odpt:operator': operator});
      return raw.filter(t => !(Date.parse(t['dct:valid']) < +o.now())).map(t => ({
        railway: t['odpt:railway'] || null, operator: t['odpt:operator'],
        status: t['odpt:trainInformationStatus'] || null,            // omitted by ODPT when service is normal
        text: t['odpt:trainInformationText'] || null,
        cause: t['odpt:trainInformationCause'] || null,
        resume: t['odpt:resumeEstimate'] || null,
        date: t['dc:date'] || null, valid: t['dct:valid'] || null
      }));
    }
    async function liveTrains(railway) {
      const raw = await query('odpt:Train', {'odpt:railway': railway});
      return raw.map(t => ({
        number: t['odpt:trainNumber'], type: t['odpt:trainType'] || null, direction: t['odpt:railDirection'] || null,
        from: t['odpt:fromStation'] || null, to: t['odpt:toStation'] || null,
        delaySec: typeof t['odpt:delay'] === 'number' ? t['odpt:delay'] : null,
        destination: t['odpt:destinationStation'] || [], cars: t['odpt:carComposition'] || null,
        date: t['dc:date'] || null, valid: t['dct:valid'] || null
      }));
    }

    // One planned train, matched exactly by its ODPT railway + train number. Nothing is matched by guesswork.
    // platform: only if ODPT's timetable for that station lists this very train; live: only if fresh.
    async function trainStatus({railway, number, station, depText}) {
      const [live, info, tt, rws, sts] = await Promise.all([
        liveTrains(railway).catch(e => ({error: e})), trainInformation(operatorOf(railway)).catch(() => []), station ? stationTimetables(station).catch(() => null) : null,
        railways(operatorOf(railway)).catch(() => ({data: []})), lineStations(railway).catch(() => ({data: []}))]);
      const spot = id => { const s = id && sts.data.find(x => x.id === id); return s && s.lat != null && s.lon != null ? [s.lon, s.lat] : null; };
      const rw = rws.data.find(r => r.id === railway), name = id => id ? rw?.stations.find(s => s.id === id)?.title || {ja: idTail(id), en: null} : null;
      const platforms = new Set((tt?.data || []).flatMap(t => t['odpt:stationTimetableObject'] || [])
        .filter(x => x['odpt:trainNumber'] === number && x['odpt:departureTime'] === depText)
        .map(x => x['odpt:platformNumber'] || x['odpt:platformName']?.ja || null));
      const platform = platforms.size === 1 ? [...platforms][0] : null;      // weekday and holiday disagree: say nothing
      const alert = info.find(i => i.railway === railway && i.status) || null;      // ODPT omits the status when service is normal
      if (live.error) return {state: 'error', error: live.error, platform, alert};
      const hit = live.find(t => t.number === number);
      if (!hit) return {state: live.length ? 'not-running' : 'unpublished', platform, alert};
      if (!fresh(hit)) return {state: 'stale', date: hit.date, platform, alert};
      return {state: 'live', delaySec: hit.delaySec, from: name(hit.from), to: name(hit.to), date: hit.date, platform, alert,
        fromLL: spot(hit.from), toLL: spot(hit.to), stationLL: spot(station)};     // where those stations are; ODPT gives no GPS position of the train
    }

    // Next departures at one station (one line), from the published timetable, optionally matched to live trains.
    async function departures(station, {holiday = false, perDirection = 3, live = true} = {}) {
      const now = o.now(), cal = calendarsFor(now, holiday), {minutes} = serviceDay(now);
      const op = station.operator;
      const [tt, rws, types, dirs] = await Promise.all([
        stationTimetables(station.id), railways(op).catch(e => ({data: [], error: e})),
        trainTypes(op).catch(e => ({data: [], error: e})), railDirections().catch(e => ({data: [], error: e}))
      ]);
      const rw = rws.data.find(r => r.id === station.railway) || null;
      const stationTitle = id => rw?.stations.find(s => s.id === id)?.title || {ja: idTail(id), en: null};
      const typeTitle = id => id ? (types.data.find(t => t.id === id)?.title || {ja: idTail(id), en: null}) : null;
      const dirTitle = id => dirs.data.find(t => t.id === id)?.title || {ja: idTail(id), en: null};

      // pick the timetable of today's calendar for each direction (first matching calendar id wins)
      const byDir = new Map();
      for (const t of tt.data.filter(t => !t['odpt:railway'] || t['odpt:railway'] === station.railway)) {
        const rank = cal.ids.indexOf(t['odpt:calendar']);
        if (rank < 0) continue;
        const d = t['odpt:railDirection'] || 'unknown', cur = byDir.get(d);
        if (!cur || rank < cur.rank) byDir.set(d, {rank, t});
      }
      let liveList = null, liveError = null, liveDate = null, liveStale = false;
      if (live && byDir.size) {
        try { const all = await liveTrains(station.railway); liveList = all.filter(fresh); liveStale = all.length > 0 && !liveList.length; liveDate = liveList.reduce((a, x) => x.date && (!a || x.date > a) ? x.date : a, null); }
        catch (e) { liveError = e; }
      }
      const directions = [...byDir.entries()].map(([dir, {t}]) => {
        const objs = (t['odpt:stationTimetableObject'] || []);
        // a train past its scheduled time stays listed only while ODPT's live delay says it may not have left yet
        const lateMin = x => { const l = x['odpt:trainNumber'] && liveList?.find(l => l.number === x['odpt:trainNumber']); return l?.delaySec > 0 ? Math.floor(l.delaySec / 60) : 0; };
        const next = objs.map(x => ({x, m: timeToMin(x['odpt:departureTime'] || x['odpt:arrivalTime'])}))
          .filter(e => e.m != null && (e.m >= minutes || e.m + lateMin(e.x) >= minutes)).sort((a, b) => a.m - b.m).slice(0, perDirection)
          .map(({x, m}) => {
            const num = x['odpt:trainNumber'] || null;
            const lt = num && liveList ? liveList.find(l => l.number === num) : null;
            return {
              time: x['odpt:departureTime'] || x['odpt:arrivalTime'], inMin: m - minutes,
              arrivalOnly: !x['odpt:departureTime'],
              type: typeTitle(x['odpt:trainType']), destination: (x['odpt:destinationStation'] || []).map(stationTitle),
              platform: x['odpt:platformNumber'] || x['odpt:platformName']?.ja || null,
              platformName: x['odpt:platformName'] || null,
              isLast: x['odpt:isLast'] === true, isOrigin: x['odpt:isOrigin'] === true,
              cars: x['odpt:carComposition'] || null, trainNumber: num,
              live: lt ? {delaySec: lt.delaySec, from: lt.from && stationTitle(lt.from), to: lt.to && stationTitle(lt.to), date: lt.date} : null
            };
          });
        const last = objs.filter(x => x['odpt:isLast'] === true).map(x => x['odpt:departureTime'] || x['odpt:arrivalTime']).pop() || null;
        return {direction: dir, title: dirTitle(dir), calendar: t['odpt:calendar'], issued: t['dct:issued'] || null, next, lastTrain: last};
      });
      return {
        station, railway: rw, calendar: cal, directions,
        timetable: {fetchedAt: tt.fetchedAt, fromCache: tt.fromCache, stale: !!tt.stale},
        live: {available: !!(liveList && liveList.length), error: liveError, stale: liveStale, providerDate: liveDate}
      };
    }

    return {query, nearbyStations, railways, lineStations, trainTypes, railDirections, stationTimetables, trainInformation, liveTrains, trainStatus, departures, base: baseUrl};
  }

  const api = {create, OdptError, calendarsFor, serviceDay, timeToMin, jstParts, idTail, operatorOf, title};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ODPT = api;
})(typeof window !== 'undefined' ? window : globalThis);
