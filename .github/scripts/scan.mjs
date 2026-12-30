// TradingFortress BIST tarama verisi: tüm hisselerin günlük mumlarından RSI, hacim ve değişim hesaplar, tek JSON dosyası üretir.
import { writeFileSync, mkdirSync } from 'node:fs';
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept': 'application/json,*/*;q=0.8' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJSON(u, tries = 4) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } catch (e) { err = e; await sleep(1500 * (i + 1) + Math.random() * 800); }
  }
  throw err;
}
async function list() {
  for (const h of ['https://piyasa.tradingfortress.com.tr', 'https://veri.tradingfortress.com.tr']) {
    try { const l = await getJSON(h + '/bist/list', 2); if (Array.isArray(l) && l.length > 100) return l.filter(x => !x[2]); } catch (_) { }
  }
  throw new Error('hisse listesi alınamadı');
}
export function rsi(c, n = 14) {
  if (c.length <= n) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
export function calc(k) { // k: [t,o,h,l,c,v] artan zaman
  // bedelli/bedelsiz bölünme düzeltmesi (günlük sınır %10: açılış önceki kapanıştan %20+ aşağıda / %25+ yukarıda ise bölünme)
  let f = 1; const a = k.map(x => x.slice());
  for (let i = a.length - 1; i > 0; i--) {
    if (f !== 1) { for (const j of [1, 2, 3, 4]) a[i][j] *= f; a[i][5] /= f; }
    const pc = k[i - 1][4], o = k[i][1]; if (pc > 0 && o > 0) { const r = o / pc; if (r < .8 || r > 1.25) f *= r; }
  }
  if (f !== 1) { for (const j of [1, 2, 3, 4]) a[0][j] *= f; a[0][5] /= f; }
  const n = a.length; if (n < 30) return null;
  const c = a.map(x => x[4]), last = c[n - 1], prev = c[n - 2];
  const v = a.map(x => x[5]), v20 = v.slice(-21, -1).reduce((s, x) => s + x, 0) / 20;
  const sma = m => n >= m ? c.slice(-m).reduce((s, x) => s + x, 0) / m : null;
  const hi = Math.max(...a.slice(-252).map(x => x[2])), lo = Math.min(...a.slice(-252).map(x => x[3]));
  const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;
  return {
    p: +last.toFixed(last < 10 ? 3 : 2), ch: r2((last / prev - 1) * 100), rsi: r1(rsi(c)), rv: v20 > 0 ? r2(v[n - 1] / v20) : null,
    tl: Math.round(v[n - 1] * last / 1e5) / 10, // milyon TL
    w: n > 5 ? r1((last / c[n - 6] - 1) * 100) : null, m: n > 21 ? r1((last / c[n - 22] - 1) * 100) : null,
    dh: r1((last / hi - 1) * 100), dl: r1((last / lo - 1) * 100),
    s50: sma(50) ? +(last > sma(50)) : null, s200: sma(200) ? +(last > sma(200)) : null, t: a[n - 1][0],
  };
}
// Kaynak bazı hisselerde günlük mumu aylarca aynı fiyatta, hacimsiz tekrarlıyor (ör. DUNYH). En az 3 günlük donuk bölümleri gerçek saatlik veriden kurar.
export function frozen(k) {
  const st = []; let run = [];
  const end = () => { if (run.length >= 3) st.push(...run); run = []; };
  for (let i = 1; i < k.length; i++) { const a = k[i - 1], b = k[i]; if (!(b[5] > 0) && b[2] === b[3] && b[1] === b[4] && b[4] === a[4]) run.push(i); else end(); }
  end(); return st;
}
export function repair(k, st, h) {
  const dk = t => Math.floor((t + 10800) / 86400), g = new Map();
  for (const c of h) { const d = dk(c[0]), x = g.get(d); if (!x) g.set(d, c.slice(1)); else { x[1] = Math.max(x[1], c[2]); x[2] = Math.min(x[2], c[3]); x[3] = c[4]; x[4] += c[5]; } }
  const o = k.map(x => x.slice()); for (const i of st) { const x = g.get(dk(k[i][0])); if (x && x[4] > 0) o[i] = [k[i][0], ...x]; } return o;
}
async function unfreeze(code, k) {
  const st = frozen(k); if (!st.length) return k;
  try { const h = toRows(await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${code}.IS?range=1y&interval=60m&includePrePost=false`)); return h ? repair(k, st, h) : k; } catch (_) { return k; }
}
function toRows(j) {
  const res = j && j.chart && j.chart.result && j.chart.result[0]; if (!res) return null;
  const t = res.timestamp || [], q = res.indicators?.quote?.[0] || {}, k = [];
  for (let i = 0; i < t.length; i++) { const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i]; if (o == null || h == null || l == null || c == null) continue; k.push([t[i], o, h, l, c, q.volume?.[i] || 0]); }
  return k;
}
async function one(code) {
  const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${code}.IS?range=1y&interval=1d&includePrePost=false&events=`);
  const k = toRows(j); if (!k) return null;
  return calc(await unfreeze(code, k));
}
if (process.argv[1] && process.argv[1].endsWith('scan.mjs')) {
  const L = await list(); const rows = []; let i = 0, fail = 0;
  const now = Math.floor(Date.now() / 1000);
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (i < L.length) {
      const [code, name] = L[i++];
      try { const d = await one(code); if (d && now - d.t < 10 * 86400) rows.push([code, name, d.p, d.ch, d.rsi, d.rv, d.tl, d.w, d.m, d.dh, d.dl, d.s50, d.s200]); } catch (e) { fail++; }
      await sleep(120);
    }
  }));
  rows.sort((a, b) => a[0] < b[0] ? -1 : 1);
  console.log('hisse', L.length, 'satır', rows.length, 'hata', fail);
  if (rows.length < L.length * 0.6) { console.error('yetersiz veri, dosya güncellenmedi'); process.exit(1); }
  mkdirSync('out', { recursive: true });
  writeFileSync('out/tarama.json', JSON.stringify({ t: now, cols: ['kod', 'ad', 'fiyat', 'gun', 'rsi', 'hacimx', 'mntl', 'hafta', 'ay', 'zirve', 'dip', 's50', 's200'], rows }));
}
