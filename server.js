const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = process.env.PORT || 8787;
const BINANCE_REST = 'https://' + 'data-api' + '.binance.vision';
const BINANCE_WS = 'wss://' + 'data-stream' + '.binance.vision/ws/!miniTicker@arr';
const ALLOWED = new Set(['/api/v3/ping', '/api/v3/ticker/24hr', '/api/v3/ticker/price', '/api/v3/klines']);
const WATCH = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'AVAXUSDT'];

const cache = new Map();
const SIG_FILE = path.join(__dirname, "signals.json");
let serverSignals = fs.existsSync(SIG_FILE) ? JSON.parse(fs.readFileSync(SIG_FILE, "utf8")) : new Array();
const saveSignals = () => { try { fs.writeFileSync(SIG_FILE, JSON.stringify(serverSignals)); } catch {} };
let lastNotified = {};

function notifyAndroid(title, text) {
  const t = title.replace(/"/g, '');
  const c = text.replace(/"/g, '');
  exec(`termux-notification --title "${t}" --content "${c}" --priority high --sound --vibrate 400,200,400`, () => {});
}

function calcEMA(arr, p) {
  const k = 2 / (p + 1);
  let e = arr[0];
  for (let i = 1; i < arr.length; i++) e = arr[i] * k + e * (1 - k);
  return e;
}

function evaluatePro(c5, c15) {
  if (!Array.isArray(c5) || !Array.isArray(c15) || c5.length < 35 || c15.length < 30) return null;

  const closed5 = c5.slice(0, -1);
  const cl5 = closed5.map(x => +x[4]), op5 = closed5.map(x => +x[1]), vols5 = closed5.map(x => +x[5]);
  const last5 = cl5[cl5.length - 1], lastOp5 = op5[op5.length - 1];
  const livePrice = +c5[c5.length - 1][4];

  const ema9_5 = calcEMA(cl5.slice(-25), 9);
  const ema21_5 = calcEMA(cl5.slice(-35), 21);

  const closed15 = c15.slice(0, -1);
  const cl15 = closed15.map(x => +x[4]);
  const ema9_15 = calcEMA(cl15.slice(-25), 9);
  const ema21_15 = calcEMA(cl15.slice(-30), 21);
  const trend15Up = cl15[cl15.length - 1] > ema21_15 && ema9_15 > ema21_15;
  const trend15Down = cl15[cl15.length - 1] < ema21_15 && ema9_15 < ema21_15;

  let g = 0, l = 0;
  for (let i = cl5.length - 14; i < cl5.length; i++) {
    const d = cl5[i] - cl5[i - 1];
    if (d >= 0) g += d; else l -= d;
  }
  const rsi = 100 - (100 / (1 + (l === 0 ? 100 : g / l)));

  const s20 = cl5.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const std = Math.sqrt(cl5.slice(-20).reduce((a, b) => a + (b - s20) ** 2, 0) / 20);
  const bbWidthPct = ((std * 4) / s20) * 100;

  if (bbWidthPct < 0.25) {
    return { direction: 'AGUARDAR', isUp: true, prob: 50, price: livePrice, reasons: ['Mercado lateral no 5m (sem força)', 'Aguardando rompimento claro'] };
  }

  if (!trend15Up && !trend15Down) {
    return { direction: 'AGUARDAR', isUp: true, prob: 50, price: livePrice, reasons: ['Gráfico de 15m indefinido', 'Aguardando alinhamento macro'] };
  }

  let sc = 50, rs = new Array();
  if (trend15Up) { sc += 16; rs.push('Tendência Macro 15m em ALTA'); }
  else { sc -= 16; rs.push('Tendência Macro 15m em BAIXA'); }

  if (ema9_5 > ema21_5 && trend15Up) { sc += 12; rs.push('EMA 9 > EMA 21 confirmada no 5m'); }
  else if (ema9_5 < ema21_5 && trend15Down) { sc -= 12; rs.push('EMA 9 < EMA 21 confirmada no 5m'); }
  else { return { direction: 'AGUARDAR', isUp: true, prob: 50, price: livePrice, reasons: ['5m e 15m divergentes', 'Bloqueado para evitar sinal falso'] }; }

  if (last5 > lastOp5 && trend15Up) { sc += 6; rs.push('Vela de 5m fechou compradora'); }
  else if (last5 < lastOp5 && trend15Down) { sc -= 6; rs.push('Vela de 5m fechou vendedora'); }

  if (rsi < 35 && trend15Up) { sc += 8; rs.push(`RSI 5m em ${rsi.toFixed(1)} (ótimo ponto de compra)`); }
  else if (rsi > 65 && trend15Down) { sc -= 8; rs.push(`RSI 5m em ${rsi.toFixed(1)} (ótimo ponto de venda)`); }
  else if (rsi > 74 && sc > 50) { sc = 55; rs.push(`Bloqueio: RSI 5m esticado (${rsi.toFixed(1)})`); }
  else if (rsi < 26 && sc < 50) { sc = 45; rs.push(`Bloqueio: RSI 5m esticado (${rsi.toFixed(1)})`); }
  else { rs.push(`RSI 5m saudável (${rsi.toFixed(1)})`); }

  const avgV = vols5.slice(-15, -1).reduce((a, b) => a + b, 0) / 14;
  if (vols5[vols5.length - 1] > avgV * 1.15) { sc += sc >= 50 ? 6 : -6; rs.push('Volume 5m acima da média'); }
  else { sc = Math.round(50 + (sc - 50) * 0.75); rs.push('Volume moderado no 5m'); }

  sc = Math.max(5, Math.min(95, Math.round(sc)));
  const isUp = sc >= 50, prob = isUp ? sc : 100 - sc;
  return { direction: isUp ? 'SUBIDA' : 'QUEDA', isUp, prob, price: livePrice, reasons: rs };
}

async function verifyResults() {
  const now = Date.now();
  for (const sig of serverSignals) {
    if (sig.status === 'PENDENTE' && now - sig.ts >= 900000) {
      try {
        const r = await fetch(`${BINANCE_REST}/api/v3/ticker/price?symbol=${sig.symbol}`);
        const d = await r.json();
        const cur = +d.price;
        if (cur > 0) {
          sig.exitPrice = cur;
          const won = sig.isUp ? (cur > sig.price) : (cur < sig.price);
          sig.status = won ? 'WIN' : 'LOSS';
          saveSignals();
          console.log(`[PLACAR 15M] ${sig.pair} (${sig.direction}): ${sig.status} | Ent: ${sig.price} -> Saiu: ${cur}`);
        }
      } catch {}
    }
  }
}

async function brain() {
  await verifyResults();
  for (const sym of WATCH) {
    try {
      const [r5, r15] = await Promise.all([
        fetch(`${BINANCE_REST}/api/v3/klines?symbol=${sym}&interval=5m&limit=40`),
        fetch(`${BINANCE_REST}/api/v3/klines?symbol=${sym}&interval=15m&limit=35`)
      ]);
      const ev = evaluatePro(await r5.json(), await r15.json());
      if (ev && ev.prob >= 76 && (!lastNotified[sym] || Date.now() - lastNotified[sym] > 900000)) {
        lastNotified[sym] = Date.now();
        const pair = sym.replace('USDT', '/USDT');
        serverSignals.unshift({
          id: Date.now(), ts: Date.now(), time: new Date().toLocaleTimeString('pt-BR'),
          symbol: sym, pair, status: 'PENDENTE', exitPrice: null, ...ev
        });
        if (serverSignals.length > 40) serverSignals.pop();
        saveSignals();
        console.log(`[SINAL PRO 5M+15M] ${pair} -> ${ev.direction} (${ev.prob}%)`);
        notifyAndroid(`TRADE AI PRO: ${pair} (${ev.direction} ${ev.prob}%)`, `Preço: ${ev.price} | ${ev.reasons[0]}`);
      }
    } catch {}
  }
}

setInterval(brain, 30000);
setTimeout(brain, 3000);

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/ping') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('pong'); }
  if (url.pathname === '/api/signals') {
    const closed = serverSignals.filter(s => s.status !== 'PENDENTE');
    const wins = closed.filter(s => s.status === 'WIN').length;
    const winRate = closed.length > 0 ? Math.round((wins / closed.length) * 100) : null;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ signals: serverSignals, wins, totalClosed: closed.length, winRate }));
  }
  if (ALLOWED.has(url.pathname)) {
    const key = url.pathname + url.search;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.time < 12000) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(cached.body);
    }
    try {
      const r = await fetch(BINANCE_REST + key);
      const body = await r.text();
      if (r.status === 200) cache.set(key, { time: Date.now(), body });
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      return res.end(body);
    } catch (e) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }
  const fp = path.join(__dirname, 'public', url.pathname === '/' ? 'index.html' : url.pathname);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    const m = url.pathname.endsWith('.json') ? 'application/manifest+json' : url.pathname.endsWith('.js') ? 'application/javascript' : url.pathname.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8';
    res.writeHead(200, { 'Content-Type': m });
    return fs.createReadStream(fp).pipe(res);
  }
  res.writeHead(404); res.end('Not found');
});

const wss = new WebSocketServer({ server, path: '/ws' });
let up = null; const clients = new Set();
function connWS() {
  if (up && (up.readyState === WebSocket.OPEN || up.readyState === WebSocket.CONNECTING)) return;
  up = new WebSocket(BINANCE_WS);
  up.on('message', d => { const t = d.toString(); for (const c of clients) if (c.readyState === WebSocket.OPEN) c.send(t); });
  up.on('close', () => { up = null; if (clients.size) setTimeout(connWS, 4000); });
  up.on('error', () => {});
}
wss.on('connection', c => { clients.add(c); connWS(); c.on('close', () => clients.delete(c)); });
server.listen(PORT, () => console.log(`TRADE AI PRO (5m + 15m Real) ativo na porta ${PORT}`));
