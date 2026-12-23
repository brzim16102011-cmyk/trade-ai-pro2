(function () {
  if (window.__TRADE_AI_PRO_MODULES_LOADED__) return;
  window.__TRADE_AI_PRO_MODULES_LOADED__ = true;

  const ProState = {
    activeTab: 'perf',
    smartAlerts: JSON.parse(localStorage.getItem('pro_smart_alerts') || '[]'),
    lastPrices: {},
    serverSignals: []
  };

  function getExistingData() {
    const appState = window.S || {};
    const sym = appState.sym || 'BTC/USDT';
    const candles = Array.isArray(appState.candles) ? appState.candles : [];
    const tick = appState.tick || {};
    const hist = Array.isArray(appState.hist) ? appState.hist : [];
    const currentPrice = (tick[sym] && tick[sym].price) || (candles.length ? candles[candles.length - 1].c : 0);
    return { sym, candles, tick, hist, currentPrice };
  }

  async function syncServerSignals() {
    try {
      const res = await fetch('/api/signals');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.signals)) ProState.serverSignals = data.signals;
      }
    } catch (_) {}
  }

  function mountUI() {
    const dock = document.createElement('div');
    dock.id = 'pro-hub-dock';
    dock.innerHTML = `<button class="pro-fab-btn" id="open-pro-hub">⚡ PRO CENTER</button>`;
    document.body.appendChild(dock);

    const drawer = document.createElement('div');
    drawer.id = 'pro-drawer';
    drawer.innerHTML = `
      <div class="pro-header">
        <h2>⚡ TRADE AI PRO — CENTRAL AVANÇADA</h2>
        <button class="pro-close" id="close-pro-hub">Fechar ✕</button>
      </div>
      <div class="pro-tabs">
        <button class="pro-tab active" data-tab="perf">📊 Performance</button>
        <button class="pro-tab" data-tab="market">🌐 Mercado</button>
        <button class="pro-tab" data-tab="risk">🛡️ Risco/Retorno</button>
        <button class="pro-tab" data-tab="ai">🧠 IA Avançada</button>
        <button class="pro-tab" data-tab="alerts">🔔 Alertas IA</button>
      </div>
      <div class="pro-body" id="pro-content"></div>
    `;
    document.body.appendChild(drawer);

    document.getElementById('open-pro-hub').onclick = () => {
      drawer.classList.add('open');
      syncServerSignals().then(renderTab);
    };
    document.getElementById('close-pro-hub').onclick = () => drawer.classList.remove('open');

    drawer.querySelectorAll('.pro-tab').forEach(btn => {
      btn.onclick = () => {
        drawer.querySelectorAll('.pro-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        ProState.activeTab = btn.dataset.tab;
        renderTab();
      };
    });
  }

  function renderPerformance() {
    const { hist } = getExistingData();
    const closed = hist.filter(h => h.status === 'WIN' || h.status === 'LOSS' || h.res === 'WIN' || h.res === 'LOSS');
    const wins = closed.filter(h => (h.status || h.res) === 'WIN').length;
    const losses = closed.length - wins;
    const winRate = closed.length ? ((wins / closed.length) * 100).toFixed(1) : '0.0';

    const byPair = {};
    closed.forEach(item => {
      const p = item.sym || item.pair || 'BTC/USDT';
      if (!byPair[p]) byPair[p] = { win: 0, total: 0 };
      byPair[p].total++;
      if ((item.status || item.res) === 'WIN') byPair[p].win++;
    });

    const pairRows = Object.keys(byPair).length
      ? Object.entries(byPair).map(([pair, s]) => {
          const rate = ((s.win / s.total) * 100).toFixed(0);
          return `<div class="pro-list-item"><strong>${pair}</strong><span>${s.win}/${s.total}</span><span class="pro-badge ${rate >= 60 ? 'pro-badge-up' : 'pro-badge-warn'}">${rate}%</span></div>`;
        }).join('')
      : `<div style="font-size:12px;color:#8b9bb4;">Sem operações finalizadas ainda.</div>`;

    const serverRows = ProState.serverSignals.length
      ? ProState.serverSignals.slice(0, 6).map(s => `<div class="pro-list-item"><span><b>${s.pair}</b> (${s.time})</span><span class="pro-badge ${s.direction === 'SUBIDA' ? 'pro-badge-up' : 'pro-badge-down'}">${s.direction} ${s.confidence}%</span></div>`).join('')
      : `<div style="font-size:12px;color:#8b9bb4;">Aguardando novos sinais do servidor 24h.</div>`;

    return `
      <div class="pro-card">
        <h3>Desempenho Real da IA</h3>
        <div class="pro-grid-2">
          <div class="pro-stat"><span>Assertividade</span><strong class="pro-up">${winRate}%</strong></div>
          <div class="pro-stat"><span>Avaliadas</span><strong>${closed.length}</strong></div>
          <div class="pro-stat"><span>Total WIN</span><strong class="pro-up">${wins}</strong></div>
          <div class="pro-stat"><span>Total LOSS</span><strong class="pro-down">${losses}</strong></div>
        </div>
      </div>
      <div class="pro-card"><h3>Precisão por Criptomoeda</h3>${pairRows}</div>
      <div class="pro-card"><h3>Últimos Sinais do Servidor 24h</h3>${serverRows}</div>
    `;
  }

  function renderMarketIntel() {
    const { sym, candles, currentPrice } = getExistingData();
    if (candles.length < 10) return `<div class="pro-card"><h3>Inteligência de Mercado</h3><p style="font-size:12px;color:#8b9bb4;">Aguardando candles no gráfico principal...</p></div>`;

    const recent = candles.slice(-30);
    const support = Math.min(...recent.map(c => Number(c.l)));
    const resistance = Math.max(...recent.map(c => Number(c.h)));
    const avgVol = recent.reduce((acc, c) => acc + Number(c.v || 0), 0) / recent.length;
    const lastVol = Number(recent[recent.length - 1].v || 0);
    const volRatio = avgVol > 0 ? ((lastVol / avgVol) * 100).toFixed(0) : 100;
    const ranges = recent.map(c => (Number(c.h) - Number(c.l)) / Number(c.c));
    const avgVolatility = ((ranges.reduce((a, b) => a + b, 0) / ranges.length) * 100).toFixed(2);
    const trend = Number(recent[recent.length - 1].c) >= Number(recent[0].c) ? 'ALTA (Bullish)' : 'BAIXA (Bearish)';

    return `
      <div class="pro-card">
        <h3>Raio-X Técnico — ${sym}</h3>
        <div class="pro-grid-2">
          <div class="pro-stat"><span>Tendência</span><strong class="${trend.includes('ALTA') ? 'pro-up' : 'pro-down'}">${trend}</strong></div>
          <div class="pro-stat"><span>Volatilidade</span><strong class="pro-warn">${avgVolatility}%</strong></div>
          <div class="pro-stat"><span>Suporte</span><strong class="pro-up">$${support.toFixed(4)}</strong></div>
          <div class="pro-stat"><span>Resistência</span><strong class="pro-down">$${resistance.toFixed(4)}</strong></div>
        </div>
      </div>
      <div class="pro-card">
        <h3>Volume e Posição</h3>
        <div class="pro-list-item"><span>Preço Atual</span><strong>$${Number(currentPrice).toFixed(4)}</strong></div>
        <div class="pro-list-item"><span>Volume Atual</span><strong>${volRatio}% da média</strong></div>
      </div>
    `;
  }

  function renderRiskManager() {
    const { sym, currentPrice } = getExistingData();
    const entry = currentPrice || 100;

    setTimeout(() => {
      const calcBtn = document.getElementById('pro-calc-risk');
      if (calcBtn) {
        calcBtn.onclick = () => {
          const banca = parseFloat(document.getElementById('pro-banca').value) || 1000;
          const riscoPct = parseFloat(document.getElementById('pro-risco-pct').value) || 1;
          const slPct = parseFloat(document.getElementById('pro-sl-pct').value) || 1.5;
          const rr = parseFloat(document.getElementById('pro-rr').value) || 2;
          const side = document.getElementById('pro-side').value;

          const riscoUsd = banca * (riscoPct / 100);
          const posSize = riscoUsd / (slPct / 100);
          const custosUsd = posSize * 0.0025;
          const slPrice = side === 'LONG' ? entry * (1 - slPct / 100) : entry * (1 + slPct / 100);
          const tpPct = slPct * rr;
          const tpPrice = side === 'LONG' ? entry * (1 + tpPct / 100) : entry * (1 - tpPct / 100);
          const lucroLiquido = (riscoUsd * rr) - custosUsd;

          document.getElementById('pro-risk-result').innerHTML = `
            <div class="pro-list-item"><span>Tamanho da Ordem</span><strong>$${posSize.toFixed(2)} USDT</strong></div>
            <div class="pro-list-item"><span>Stop-Loss (${slPct}%)</span><strong class="pro-down">$${slPrice.toFixed(4)}</strong></div>
            <div class="pro-list-item"><span>Take-Profit (${tpPct.toFixed(2)}%)</span><strong class="pro-up">$${tpPrice.toFixed(4)}</strong></div>
            <div class="pro-list-item"><span>Taxas + Slippage</span><span class="pro-warn">-$${custosUsd.toFixed(2)} USDT</span></div>
            <div class="pro-list-item"><span>Lucro Líquido Est.</span><strong class="pro-up">+$${lucroLiquido.toFixed(2)} USDT</strong></div>
          `;
        };
      }
    }, 30);

    return `
      <div class="pro-card">
        <h3>Gestão de Risco — ${sym}</h3>
        <div class="pro-grid-2">
          <div class="pro-input-group"><label>Banca (USDT)</label><input type="number" id="pro-banca" value="1000"></div>
          <div class="pro-input-group"><label>Risco/Trade (%)</label><input type="number" id="pro-risco-pct" value="1" step="0.5"></div>
          <div class="pro-input-group"><label>Stop-Loss (%)</label><input type="number" id="pro-sl-pct" value="1.5" step="0.1"></div>
          <div class="pro-input-group"><label>Risco/Retorno</label><select id="pro-rr"><option value="1.5">1 : 1.5</option><option value="2" selected>1 : 2.0</option><option value="3">1 : 3.0</option></select></div>
        </div>
        <div class="pro-input-group"><label>Direção (Base: $${Number(entry).toFixed(4)})</label><select id="pro-side"><option value="LONG">COMPRA (LONG)</option><option value="SHORT">VENDA (SHORT)</option></select></div>
        <button class="pro-btn" id="pro-calc-risk">Calcular Gestão</button>
      </div>
      <div class="pro-card" id="pro-risk-result"><div style="font-size:12px;color:#8b9bb4;">Toque em Calcular Gestão acima.</div></div>
    `;
  }

  function renderAdvancedAI() {
    const { sym, candles } = getExistingData();
