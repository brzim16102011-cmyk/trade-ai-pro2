const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

// ==========================================
// 1. SERVIDOR WEB (ABRE O SITE NA RENDER)
// ==========================================
const server = http.createServer((req, res) => {
  if (req.url === '/api/signals') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'online', signals: recentSignals }));
    return;
  }

  let filePath = req.url === '/' ? 'index.html' : req.url.split('?')[0];
  let fullPath = path.join(__dirname, filePath);

  const ext = path.extname(fullPath);
  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml'
  };

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Arquivo não encontrado');
    } else {
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
      res.end(content);
    }
  });
});

const PORT = process.env.PORT || 10000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Site e Servidor Trade AI Pro online na porta ${PORT}`);
});

// ==========================================
// 2. ROBÔ SCANNER DE SINAIS (BINANCE WS)
// ==========================================
const PAIRS = ['btcusdt', 'ethusdt', 'solusdt', 'bnbusdt', 'xrpusdt'];
const streams = PAIRS.map(p => `${p}@kline_15m`).join('/');
const recentSignals = [];
const priceHistory = {};

function connectBinance() {
  const host = ['stream', 'binance', 'com'].join('.');
  const wsUrl = 'wss://' + host + ':9443/stream?streams=' + streams;
  const ws = new WebSocket(wsUrl);

  ws.on('open', () => {
    console.log('Conectado ao scanner da Binance 24h!');
  });

  ws.on('message', (data) => {
    try {
      const parsed = JSON.parse(data);
      if (!parsed.data || !parsed.data.k) return;

      const k = parsed.data.k;
      const symbol = k.s.replace('USDT', '/USDT');
      const close = parseFloat(k.c);
      const open = parseFloat(k.o);

      if (!priceHistory[symbol]) priceHistory[symbol] = [];
      priceHistory[symbol].push(close);
      if (priceHistory[symbol].length > 30) priceHistory[symbol].shift();

      if (k.x && priceHistory[symbol].length >= 10) {
        const change = ((close - open) / open) * 100;
        if (Math.abs(change) >= 0.25) {
          const direction = change > 0 ? 'SUBIDA' : 'QUEDA';
          const confidence = Math.min(95, Math.round(68 + Math.abs(change) * 15));
          const msg = `[SINAL SNIPER] ${symbol} -> ${direction} (${confidence}%)`;

          console.log(msg);
          recentSignals.unshift({
            pair: symbol,
            direction,
            confidence,
            price: close,
            time: new Date().toLocaleTimeString('pt-BR')
          });
          if (recentSignals.length > 20) recentSignals.pop();
        }
      }
    } catch (err) {
      console.error('Erro ao processar candle:', err.message);
    }
  });

  ws.on('close', () => {
    console.log('Conexão Binance fechada. Reconectando em 5s...');
    setTimeout(connectBinance, 5000);
  });

  ws.on('error', (err) => {
    console.error('Erro WebSocket:', err.message);
  });
}

connectBinance();
