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

function evaluateTriple(c1, c5, c15) {
  if (!Array.isArray(c1) || !Array.isArray(c5) || !Array.isArray(c15) || c1.length < 30 || c5.length < 25 || c15.length < 25) return null;

  // Usa apenas velas fechadas (descarta a última vela em formação)
  const closed1 = c1.slice(0, -1);
  const cl = closed1.map(x => +x[4]), op = closed1.map(x => +x[1]), vols = closed1.map(x => +x[5]);
  const last = cl[cl.length - 1], lastOp = op[op.length - 1];
  const livePrice = +c1[c1.length - 1][4];

  const ema9 = calcEMA(cl.slice(-25), 9), ema21 = calcEMA(cl.slice(-35), 21);
  const cl5 = c5.slice(0, -1).map(x => +x[4]), trend5Up = cl5[cl5.length - 1] >= calcEMA(cl5.slice(-30), 21);
  const cl15 = c15.slice(0, -1).map(x => +x[4]), trend15Up = cl15[cl15.length - 1] >= calcEMA(cl15.slice(-30), 21);

  let g = 0, l = 0;
  for (let i = cl.length - 14; i < cl.length; i++) {
    const d = cl[i] - cl[i - 1];
    if (d >= 0) g += d; else l -= d;
  }
  const rsi = 100 - (100 / (1 + (l === 0 ? 100 : g / l)));
  const s20 = cl.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const std = Math.sqrt(cl.slice(-20).reduce((a, b) => a + (b - s20) ** 2, 0) / 20);
  const bbWidthPct = ((std * 4) / s20) * 100;

  // Filtro 1: Mercado lateralizado
  if (bbWidthPct < 0.16) {
    return { direction: 'AGUARDAR', isUp: true, prob: 50, price: livePrice, reasons: ['Mercado lateral (sem força)', 'Aguardando rompimento'] };
  }

  // Filtro 2: Trava Tripla de Tendência (15m e 5m precisam concordar)
  if (trend15Up !== trend5Up) {
    return { direction: 'AGUARDAR', isUp: true, prob: 50, price: livePrice, reasons: ['15m e 5m em direções opostas', 'Evitando entrada contra tendência'] };
  }

  let sc = 50, rs = new Array();
  if (trend15Up && trend5Up) { sc += 16; rs.push('15m e 5m alinhados em ALTA'); }
  else { sc -= 16; rs.push('15m e 5m alinhados em BAIXA'); }

  if (ema9 > ema21 && trend15Up) { sc += 10; rs.push('EMA 9 > EMA 21 (1m)'); }
  else if (ema9 < ema21 && !trend15Up) { sc -= 10; rs.push('EMA 9 < EMA 21 (1m)'); }

  if (last > lastOp) { sc += 6; rs.push('Última vela fechou positiva'); }
  else { sc -= 6; rs.push('Última vela fechou negativa'); }

  if (rsi < 30 && trend15Up) { sc += 10; rs.push(`RSI ${rsi.toFixed(1)} (pullback de compra)`); }
  else if (rsi > 70 && !trend15Up) { sc -= 10; rs.push(`RSI ${rsi.toFixed(1)} (pullback de venda)`); }
  else if (rsi > 72 && sc > 50) { sc = 55; rs.push(`Bloqueio: RSI ${rsi.toFixed(1)} esticado no topo`); }
  else if (rsi < 28 && sc < 50) { sc = 45; rs.push(`Bloqueio: RSI ${rsi.toFixed(1)} esticado no fundo`); }
  else { rs.push(`RSI equilibrado (${rsi.toFixed(1)})`); }

  const avgV = vols.slice(-15, -1).reduce((a, b) => a + b, 0) / 14;
  if (vols[vols.length - 1] > avgV * 1.2) { sc += sc >= 50 ? 6 : -6; rs.push('Volume acima da média'); }
  else { sc = Math.round(50 + (sc - 50) * 0.7); rs.push('Volume baixo'); }

  sc = Math.max(5, Math.min(95, Math.round(sc)));
  const isUp = sc >= 50, prob = isUp ? sc : 100 - sc;
  return { direction: isUp ? 'SUBIDA' : 'QUEDA', isUp, prob, price: livePrice, reasons: rs };
}

async function verifyResults() {
  const now = Date.now();
  for (const sig of serverSignals) {
    if (sig.status === 'PENDENTE' && now - sig.ts >= 300000) {
      try {
        const r = await fetch(`${BINANCE_REST}/api/v3/ticker/price?symbol=${sig.symbol}`);
        const d = await r.json();
        const cur = +d.price;
        if (cur > 0) {
          sig.exitPrice = cur;
          const won = sig.isUp ? (cur > sig.price) : (cur < sig.price);
          sig.status = won ? 'WIN' : 'LOSS';
          saveSignals();
          console.log(`[PLACAR 5M] ${sig.pair} (${sig.direction}): ${sig.status} | Ent: ${sig.price} -> Saiu: ${cur}`);
        }
      } catch {}
    }
  }
}

async function brain() {
  await verifyResults();
  for (const sym of WATCH) {
    try {
      const [r1, r5, r15] = await Promise.all([
        fetch(`${BINANCE_REST}/api/v3/klines?symbol=${sym}&interval=1m&limit=40`),
        fetch(`${BINANCE_REST}/api/v3/klines?symbol=${sym}&interval=5m&limit=35`),
        fetch(`${BINANCE_REST}/api/v3/klines?symbol=${sym}&interval=15m&limit=35`)
      ]);
      const ev = evaluateTriple(await r1.json(), await r5.json(), await r15.json());
      if (ev && ev.prob >= 72 && (!lastNotified[sym] || Date.now() - lastNotified[sym] > 360000)) {
        lastNotified[sym] = Date.now();
        const pair = sym.replace('USDT', '/USDT');
        serverSignals.unshift({
          id: Date.now(), ts: Date.now(), time: new Date().toLocaleTimeString('pt-BR'),
          symbol: sym, pair, status: 'PENDENTE', exitPrice: null, ...ev
        });
        if (serverSignals.length > 40) serverSignals.pop();
        saveSignals();
        console.log(`[SINAL SNIPER] ${pair} -> ${ev.direction} (${ev.prob}%)`);
        notifyAndroid(`TRADE AI SNIPER: ${pair} (${ev.direction} ${ev.prob}%)`, `Preço: ${ev.price} | ${ev.reasons[0]}`);
      }
    } catch {}
  }
}

setInterval(brain, 25000);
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
server.listen(PORT, () => console.log(`TRADE AI SNIPER (15m+5m+1m + Placar WIN/LOSS) ativo na porta ${PORT}`));
