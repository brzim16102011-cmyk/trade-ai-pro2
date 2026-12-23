(function () {
  if (window.__TRADE_AI_PRO_MODULES_LOADED__) return;
  window.__TRADE_AI_PRO_MODULES_LOADED__ = true;

  const ProState = {
    activeTab: 'perf',
    smartAlerts: JSON.parse(localStorage.getItem('pro_smart_alerts') || '[]'),
    lastPrices: {},
    serverSignals: []
  };

  // Lê dados reais da tela e memória do TRADE AI PRO sem alterar nada
  function getExistingData() {
    // 1. Par ativo no gráfico
    const titleEl = document.body.innerText.match(/GRÁFICO\s*[—-]\s*([A-Z0-9]+\/USDT)/i);
    const sym = (window.selPair || (titleEl && titleEl[1]) || 'ETH/USDT').toUpperCase();

    // 2. Preço atual visível na tela
    let currentPrice = 0;
    const priceMatch = document.body.innerText.match(/GRÁFICO\s*[—-]\s*[A-Z0-9]+\/USDT[\s\S]{0,60}?([\d\.]+,\d+)/i);
    if (priceMatch) {
      currentPrice = parseFloat(priceMatch[1].replace(/\./g, '').replace(',', '.'));
    }

    // 3. Sinais reais de WIN / LOSS / PENDENTE da aba Alertas
    const realSignals = [];
    const lines = document.body.innerText.split('\n').map(l => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^([A-Z0-9]+\/USDT)\s*[•·-]\s*(SUBIDA|QUEDA)/i);
      if (m) {
        const pair = m[1].toUpperCase();
        const dir = m[2].toUpperCase();
        const block = lines.slice(i, i + 5).join(' ');
        const statusMatch = block.match(/\b(WIN|LOSS|PENDENTE)\b/i);
        const confMatch = block.match(/(\d{2,3})%/);
        if (statusMatch) {
          realSignals.push({
            pair,
            dir,
            status: statusMatch[1].toUpperCase(),
            conf: confMatch ? Number(confMatch[1]) : 72
          });
        }
      }
    }

    // 4. Candles reais se expostos globalmente
    const candles = Array.isArray(window.candles) ? window.candles : (window.S && Array.isArray(window.S.candles) ? window.S.candles : []);

    // 5. Banca virtual atual
    let banca = 10000;
    const bancaMatch = document.body.innerText.match(/Banca Virtual\s*([\d\.]+,\d+)/i);
    if (bancaMatch) {
      banca = parseFloat(bancaMatch[1].replace(/\./g, '').replace(',', '.')) || 10000;
    }

    return { sym, currentPrice, realSignals, candles, banca };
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
    if (document.getElementById('pro-hub-dock')) return;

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

  // 1. AI PERFORMANCE CENTER (Puxa os WIN/LOSS reais da aba Alertas)
  function renderPerformance() {
    const { realSignals } = getExistingData();
    const closed = realSignals.filter(s => s.status === 'WIN' || s.status === 'LOSS');
    const wins = closed.filter(s => s.status === 'WIN').length;
    const losses = closed.filter(s => s.status === 'LOSS').length;
    const pendentes = realSignals.filter(s => s.status === 'PENDENTE').length;
    const winRate = closed.length ? ((wins / closed.length) * 100).toFixed(1) : '0.0';

    const byPair = {};
    closed.forEach(s => {
      if (!byPair[s.pair]) byPair[s.pair] = { win: 0, total: 0 };
      byPair[s.pair].total++;
      if (s.status === 'WIN') byPair[s.pair].win++;
    });

    const pairRows = Object.keys(byPair).length
      ? Object.entries(byPair).map(([pair, st]) => {
          const rate = ((st.win / st.total) * 100).toFixed(0);
          return `<div class="pro-list-item">
            <strong>${pair}</strong>
            <span>${st.win}/${st.total} acertos</span>
            <span class="pro-badge ${rate >= 60 ? 'pro-badge-up' : 'pro-badge-warn'}">${rate}%</span>
          </div>`;
        }).join('')
      : `<div style="font-size:12px;color:#8b9bb4;">Abra a aba <b>Alertas</b> uma vez para sincronizar o histórico de WIN/LOSS.</div>`;

    const historyRows = realSignals.slice(0, 8).map(s => `
      <div class="pro-list-item">
        <span><b>${s.pair}</b> • ${s.dir}</span>
        <span class="pro-badge ${s.status === 'WIN' ? 'pro-badge-up' : (s.status === 'LOSS' ? 'pro-badge-down' : 'pro-badge-warn')}">${s.status} (${s.conf}%)</span>
      </div>`).join('');

    return `
      <div class="pro-card">
        <h3>Placar Real da IA (Sinais Concluídos)</h3>
        <div class="pro-grid-2">
          <div class="pro-stat"><span>Taxa de Acerto</span><strong class="pro-up">${winRate}%</strong></div>
          <div class="pro-stat"><span>Em Aberto (Pendente)</span><strong class="pro-warn">${pendentes}</strong></div>
          <div class="pro-stat"><span>Total WIN</span><strong class="pro-up">${wins}</strong></div>
          <div class="pro-stat"><span>Total LOSS</span><strong class="pro-down">${losses}</strong></div>
        </div>
      </div>
      <div class="pro-card">
        <h3>Precisão por Criptomoeda</h3>
        ${pairRows}
      </div>
      <div class="pro-card">
        <h3>Histórico Recente de Previsões</h3>
        ${historyRows || '<div style="font-size:12px;color:#8b9bb4;">Nenhum sinal lido ainda.</div>'}
      </div>
    `;
  }

  // 2. INTELIGÊNCIA DE MERCADO (Puxa altas/baixas 24h e candles reais)
  function renderMarketIntel() {
    const { sym, currentPrice, candles } = getExistingData();
    const altasMatch = document.body.innerText.match(/Em Alta \(24h\)\s*(\d+)/i);
    const baixasMatch = document.body.innerText.match(/Em Baixa \(24h\)\s*(\d+)/i);
    const emAlta = altasMatch ? Number(altasMatch[1]) : 0;
    const emBaixa = baixasMatch ? Number(baixasMatch[1]) : 0;
    const total = emAlta + emBaixa;
    const sentimento = total > 0 ? (emAlta > emBaixa ? `COMPRADOR (${((emAlta / total) * 100).toFixed(0)}% em alta)` : `VENDEDOR (${((emBaixa / total) * 100).toFixed(0)}% em baixa)`) : 'NEUTRO';

    let suporte = currentPrice ? currentPrice * 0.992 : 0;
    let resistencia = currentPrice ? currentPrice * 1.008 : 0;
    let volStatus = 'Normal';

    if (candles.length >= 15) {
      const recent = candles.slice(-25);
      suporte = Math.min(...recent.map(c => Number(c.l || c.low || suporte)));
      resistencia = Math.max(...recent.map(c => Number(c.h || c.high || resistencia)));
      const rangePct = ((resistencia - suporte) / (suporte || 1)) * 100;
      volStatus = rangePct > 1.5 ? `Alta (${rangePct.toFixed(2)}%)` : `Moderada (${rangePct.toFixed(2)}%)`;
    }

    return `
      <div class="pro-card">
        <h3>Raio-X do Mercado — ${sym}</h3>
        <div class="pro-grid-2">
          <div class="pro-stat"><span>Força Global 24h</span><strong class="${emAlta >= emBaixa ? 'pro-up' : 'pro-down'}">${sentimento}</strong></div>
          <div class="pro-stat"><span>Volatilidade</span><strong class="pro-warn">${volStatus}</strong></div>
          <div class="pro-stat"><span>Suporte Estimado</span><strong class="pro-up">$${suporte.toFixed(4)}</strong></div>
          <div class="pro-stat"><span>Resistência Estimada</span><strong class="pro-down">$${resistencia.toFixed(4)}</strong></div>
        </div>
      </div>
      <div class="pro-card">
        <h3>Leitura de Fluxo Atual</h3>
        <div class="pro-list-item"><span>Moeda Selecionada</span><strong>${sym}</strong></div>
        <div class="pro-list-item"><span>Cotação Atual</span><strong>$${currentPrice.toFixed(4)}</strong></div>
        <div class="pro-list-item"><span>Ativos em Alta vs Baixa</span><span>${emAlta} ↑ / ${emBaixa} ↓</span></div>
      </div>
    `;
  }

  // 3. GESTÃO DE RISCO PROFISSIONAL (Usa sua banca virtual e preço atual)
  function renderRiskManager() {
    const { sym, currentPrice, banca } = getExistingData();
    const entry = currentPrice || 1000;

    setTimeout(() => {
      const btn = document.getElementById('pro-calc-risk');
      if (btn) {
        btn.onclick = () => {
          const cap = parseFloat(document.getElementById('pro-banca').value) || 1000;
          const riskPct = parseFloat(document.getElementById('pro-risco-pct').value) || 1;
          const slPct = parseFloat(document.getElementById('pro-sl-pct').value) || 0.5;
          const rr = parseFloat(document.getElementById('pro-rr').value) || 2;
          const side = document.getElementById('pro-side').value;

          const riscoUsd = cap * (riskPct / 100);
          const posSize = riscoUsd / (slPct / 100);
          const custosUsd = posSize * 0.0025; // Taxa Binance 0.20% + Slippage 0.05%
