/* Footpath – official English names for Japanese stations, lines and train types.
 * Sources, in this order: ODPT titles (the operators' own English), English already in the timetable's text,
 * then names-en.json (stations: OpenStreetMap name:en; lines: open-data-jp-railway-lines). Nothing is translated or romanised by guesswork:
 * a name without a published English form keeps its Japanese name. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Names = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // Train types as printed on English signs and timetables (ODPT train type titles; 新快速 etc. from JR's own English pages).
  const TYPES = {'普通': 'Local', '各停': 'Local', '各駅停車': 'Local', '快速': 'Rapid', '急行': 'Express', '特急': 'Limited Express', '準急': 'Semi Express', '快速急行': 'Rapid Express',
    '通勤快速': 'Commuter Rapid', '通勤急行': 'Commuter Express', '通勤特急': 'Commuter Limited Express', '快特': 'Rapid Limited Express', 'エアポート快特': 'Airport Rapid Limited Express',
    'アクセス特急': 'Access Express', '新快速': 'Special Rapid', '特別快速': 'Special Rapid', '紀州路快速': 'Kishuji Rapid', '大和路快速': 'Yamatoji Rapid', 'みやこ路快速': 'Miyakoji Rapid', '関空快速': 'Kansai Airport Rapid', 'Fライナー': 'F-Liner', 'Sトレイン': 'S-TRAIN', 'THライナー': 'TH-LINER'};
  // Named trains: the operators' own spelling.
  const TRAINS = {'のぞみ': 'Nozomi', 'ひかり': 'Hikari', 'こだま': 'Kodama', 'みずほ': 'Mizuho', 'さくら': 'Sakura', 'つばめ': 'Tsubame', 'はやぶさ': 'Hayabusa', 'はやて': 'Hayate', 'やまびこ': 'Yamabiko',
    'なすの': 'Nasuno', 'こまち': 'Komachi', 'つばさ': 'Tsubasa', 'とき': 'Toki', 'たにがわ': 'Tanigawa', 'かがやき': 'Kagayaki', 'はくたか': 'Hakutaka', 'つるぎ': 'Tsurugi', 'あさま': 'Asama',
    'はるか': 'Haruka', 'サンダーバード': 'Thunderbird', 'くろしお': 'Kuroshio', 'ひのとり': 'Hinotori', 'ラピート': "rapi:t", 'スカイライナー': 'Skyliner', '成田エクスプレス': "Narita Express", 'あずさ': 'Azusa',
    'かいじ': 'Kaiji', 'ひたち': 'Hitachi', 'ときわ': 'Tokiwa', '踊り子': 'Odoriko', 'サフィール踊り子': 'Saphir Odoriko', '湘南': 'Shonan'};
  // Major lines outside the ODPT area, and the ones names-en.json has no English for.
  const LINES = {'東海道新幹線': 'Tokaido Shinkansen', '山陽新幹線': 'Sanyo Shinkansen', '九州新幹線': 'Kyushu Shinkansen', '西九州新幹線': 'Nishi Kyushu Shinkansen', '東北新幹線': 'Tohoku Shinkansen',
    '北海道新幹線': 'Hokkaido Shinkansen', '上越新幹線': 'Joetsu Shinkansen', '北陸新幹線': 'Hokuriku Shinkansen', '山形新幹線': 'Yamagata Shinkansen', '秋田新幹線': 'Akita Shinkansen',
    '東海道本線': 'Tokaido Main Line', '山陽本線': 'Sanyo Main Line', '東北本線': 'Tohoku Main Line', 'JR京都線': 'JR Kyoto Line', 'JR神戸線': 'JR Kobe Line', '琵琶湖線': 'Biwako Line', 'JR宝塚線': 'JR Takarazuka Line',
    'JR東西線': 'JR Tozai Line', '大阪環状線': 'Osaka Loop Line', '学研都市線': 'Gakkentoshi Line', '大和路線': 'Yamatoji Line', '阪和線': 'Hanwa Line', 'おおさか東線': 'Osaka Higashi Line', '奈良線': 'Nara Line', '湖西線': 'Kosei Line', 'JRゆめ咲線': 'JR Yumesaki Line',
    '御堂筋線': 'Midosuji Line', '谷町線': 'Tanimachi Line', '四つ橋線': 'Yotsubashi Line', '中央線': 'Chuo Line', '千日前線': 'Sennichimae Line', '堺筋線': 'Sakaisuji Line', '長堀鶴見緑地線': 'Nagahori Tsurumi-ryokuchi Line', '今里筋線': 'Imazatosuji Line',
    '京都線': 'Kyoto Line', '神戸線': 'Kobe Line', '宝塚線': 'Takarazuka Line', '千里線': 'Senri Line', '嵐山線': 'Arashiyama Line', '難波線': 'Namba Line', 'なんば線': 'Namba Line', '大阪線': 'Osaka Line', '南大阪線': 'Minami-Osaka Line', '名古屋線': 'Nagoya Line',
    '京阪本線': 'Keihan Main Line', '南海本線': 'Nankai Main Line', '高野線': 'Koya Line', '烏丸線': 'Karasuma Line', '東西線': 'Tozai Line', '西神・山手線': 'Seishin-Yamate Line', '海岸線': 'Kaigan Line', 'ポートライナー': 'Port Liner', '六甲ライナー': 'Rokko Liner',
    '東山線': 'Higashiyama Line', '名城線': 'Meijo Line', '名港線': 'Meiko Line', '鶴舞線': 'Tsurumai Line', '桜通線': 'Sakura-dori Line', '箱崎線': 'Hakozaki Line', '七隈線': 'Nanakuma Line', '南北線': 'Namboku Line', '東豊線': 'Toho Line', 'ゆいレール': 'Yui Rail',
    '東海道線': 'Tokaido Line', '山陽線': 'Sanyo Line', '函館本線': 'Hakodate Main Line', '室蘭本線': 'Muroran Main Line', '奥羽本線': 'Ou Main Line', '中央本線': 'Chuo Main Line', '関西本線': 'Kansai Main Line', '北陸本線': 'Hokuriku Main Line', '山陰本線': "San'in Main Line",
    '鹿児島本線': 'Kagoshima Main Line', '日豊本線': 'Nippo Main Line', '長崎本線': 'Nagasaki Main Line', '筑肥線': 'Chikuhi Line', '飯田線': 'Iida Line', '姫新線': 'Kishin Line', 'ことでん長尾線': 'Kotoden Nagao Line', 'ことでん琴平線': 'Kotoden Kotohira Line',
    '近鉄特急': 'Kintetsu Limited Express', 'エアポート': 'Rapid Airport'};
  const LOOPS = {'内回り': 'Inner Loop', '外回り': 'Outer Loop'};

  const isJa = s => /[\u3040-\u30ff\u3400-\u9fff々〆]/.test(s || '');
  // Signs in Japan are read and typed without macrons far more often than with them, and ODPT titles have none.
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const norm = s => plain(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  // "HanedaAirportTerminal1and2" (the tail of a real ODPT id) -> "Haneda Airport Terminal 1 and 2"
  const splitId = s => s.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/([0-9])([A-Za-z])/g, '$1 $2');
  const km = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111;

  // "scrape-jreast-yamanote:odpt.Station:JR-East.Yamanote.Osaki" -> ODPT ids. Only ids that really are operator.line.station.
  function odptIds(id) {
    const m = /(?:^|:)([A-Z][A-Za-z-]*)\.([A-Z][A-Za-z]*)\.([A-Z][A-Za-z0-9-]*)$/.exec(id || '');
    return m ? {railway: `odpt.Railway:${m[1]}.${m[2]}`, operator: 'odpt.Operator:' + m[1], station: `odpt.Station:${m[1]}.${m[2]}.${m[3]}`, tail: m[3]} : null;
  }
  // "渋谷 Shibuya": some timetables print both.
  function embedded(name) {
    const m = /^(.*[\u3040-\u30ff\u3400-\u9fff々〉）].*?)\s+([A-Za-zÀ-ž][^\u3040-\u30ff\u3400-\u9fff]*)$/.exec(name || '');
    return m ? {ja: m[1].trim(), en: plain(m[2])} : null;
  }

  function create(data) {
    const st = (data && data.stations) || {}, ln = (data && data.lines) || {};
    let byEn = null;
    const official = en => {        // "MinamiKurihashi" -> "Minami-Kurihashi", the published spelling of the same letters
      if (!byEn) { byEn = new Map(); for (const v of Object.values(st)) for (const e of typeof v === 'string' ? [v] : v.map(x => x[0])) byEn.set(norm(e), e); }
      return byEn.get(norm(en)) || null;
    };
    // near: the ends of the trip, [[lon, lat], …]. The same kanji can be read differently in two cities (日本橋 is Nihombashi in
    // Tokyo, Nippombashi in Osaka), so one that could be either stays Japanese.
    function station(name, {tail, near} = {}) {
      const e = embedded(name); if (e) return e.en;
      if (!isJa(name)) return name ? official(name) || splitId(name) : null;
      const same = [name, name.replace(/ヶ/g, 'ケ'), name.replace(/ケ/g, 'ヶ')].find(x => Object.hasOwn(st, x)), hit = same ? st[same] : null;   // 三国ヶ丘 = 三国ケ丘
      if (!hit) { const base = name.replace(/[〈（(<].*$/, '').replace(/駅$/, ''); return base && base !== name ? station(base, {tail, near}) : null; }
      if (typeof hit === 'string') return hit;
      if (tail) { const t = hit.find(h => norm(h[0]) === norm(tail)); if (t) return t[0]; }
      if (!near) return null;
      const by = new Set(hit.filter(h => near.some(p => km(p, [h[2], h[1]]) < 60)).map(h => h[0]));
      return by.size === 1 ? [...by][0] : null;
    }
    function line(name) {
      if (!name) return null; if (!isJa(name)) return name;
      if (TRAINS[name]) return TRAINS[name];
      const loop = /[（(](内回り|外回り)/.exec(name), base = name.replace(/[（(].*$/, '').trim();
      const get = x => Object.hasOwn(LINES, x) ? LINES[x] : Object.hasOwn(ln, x) ? ln[x] : null, all = l => l.length > 1 && l.every(Boolean) ? l.join(' / ') : null;
      // "東海道本線（JR京都線・神戸線・琵琶湖線）": the brackets hold the names on the signs
      const signs = /（([^（）]*)）$/.exec(name), en = (signs && all(signs[1].split('・').map(x => get('JR' + x) || get(x)))) || get(base) || all([...new Set(name.replace(/^JR(?=.*本線)/, '').replace(/[（(][^（）()]*[）)]/g, '').split('・'))].map(x => get(x.trim()))) || get(name.replace(/^JR|[（(].*$/g, ''));
      return en ? en + (loop ? ` (${LOOPS[loop[1]]})` : '') : null;
    }
    // "特急 はるか22号 京都", "押上〈スカイツリー前〉行" -> {train: 'Haruka 22', to: 'Kyoto'}; to is null unless every part has an English name
    function headsign(text, {near, odpt} = {}) {
      let h = String(text || '').trim(), train = null, kind = null;
      const lead = /^[（(]([^）)]*)[）)]\s*/.exec(h); if (lead) h = h.slice(lead[0].length);
      const both = embedded(h);
      if (!both) {
        const parts = h.split(/[\s　]+/);
        while (parts.length > 1) {
          const n = /^(.+?)(\d+)号$/.exec(parts[0]);
          if (n) { train = TRAINS[n[1]] ? `${TRAINS[n[1]]} ${n[2]}` : null; parts.shift(); } else if (TYPES[parts[0]] || TRAINS[parts[0]] || /(快速|急行|特急|準急|普通|ライナー|号)$/.test(parts[0])) { kind = kind || TYPES[parts[0]] || null; parts.shift(); } else break;
        }
        h = parts.join(' ').replace(/(行き|行|方面)$/, '').trim();
      }
      if (!h) return {train, kind, to: null, ja: null};
      const one = x => (odpt && odpt(x)) || station(x, {near});
      let to = both ? both.en : one(h);
      if (!to && h.includes('・')) { const all = h.split('・').map(one); if (all.every(Boolean)) to = all.join(' / '); }
      return {train, kind, to, ja: both ? both.ja : h};
    }
    const type = t => t ? (isJa(t) ? TYPES[t] || null : t) : null;
    return {station, line, headsign, type, official};
  }

  // The Latin tail of a timetable id ("tokaido.Shin-Osaka") is the last resort.
  const latinTail = id => { const m = /[.:]([A-Z][A-Za-z0-9-]+)$/.exec(id || ''); return m ? splitId(m[1]) : null; };

  // Adds seg.en = {line, type, train, from, to, dest, code} to every train of the journeys. The Japanese fields stay untouched.
  // odpt (optional): {railways(operator), lineStations(railway)} of odpt.js. If ODPT is slow or down, the rest still works.
  async function enrich(journeys, {names, odpt, near, waitMs = 3500} = {}) {
    const trains = journeys.flatMap(j => j.segments.filter(s => s.kind === 'train')), rail = new Map(), lines = new Map();
    const refs = trains.flatMap(s => [odptIds(s.fromId), odptIds(s.toId)]).filter(Boolean);
    if (odpt && refs.length) {
      const jobs = [...new Set(refs.map(r => r.operator))].map(op => odpt.railways(op).then(r => r.data.forEach(x => lines.set(x.id, x))).catch(() => {}))
        .concat([...new Set(refs.map(r => r.railway))].map(rw => odpt.lineStations(rw).then(r => rail.set(rw, r.data)).catch(() => {})));
      let timer; await Promise.race([Promise.all(jobs), new Promise(r => { timer = setTimeout(r, waitMs); })]); clearTimeout(timer);
    }
    const strip = s => String(s || '').replace(/[〈（(<].*$/, '');
    const titled = (rw, test) => (rail.get(rw) || []).find(x => x.title.en && test(x))?.title.en || null;
    for (const s of trains) {
      const a = odptIds(s.fromId), b = odptIds(s.toId), rw = a && lines.get(a.railway);
      const at = (ref, name, id) => (ref && titled(ref.railway, x => x.id === ref.station)) || names.station(name, {tail: ref && ref.tail, near}) || latinTail(id);
      const loop = /[（(](内回り|外回り)/.exec(s.line);
      const h = names.headsign(s.headsign, {near, odpt: x => a && titled(a.railway, y => strip(y.title.ja) === strip(x) || (!isJa(x) && norm(y.title.en) === norm(x)))});
      s.en = {line: rw && rw.title.en ? rw.title.en + (loop ? ` (${LOOPS[loop[1]]})` : '') : names.line(s.line), code: (rw && rw.code) || null,
        type: names.type(s.short) || (!s.short && h.kind) || null, train: h.train, from: at(a, s.from, s.fromId), to: at(b, s.to, s.toId), dest: h.to, destJa: h.ja, odpt: !!rw || !!(a && rail.get(a.railway))};
    }
    for (const j of journeys) j.segments.forEach((x, i) => {      // walks name the stations of the trains around them
      if (x.kind !== 'walk') return;
      x.enFrom = j.segments.slice(0, i).reverse().find(y => y.kind === 'train')?.en.to || null; x.enTo = j.segments.slice(i + 1).find(y => y.kind === 'train')?.en.from || null;
    });
    return journeys;
  }
  return {create, enrich, odptIds, embedded, isJa, plain, TYPES, TRAINS};
});
