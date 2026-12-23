(function () {
  if (window.__TRADE_AI_PRO_MODULES_LOADED__) return;
  window.__TRADE_AI_PRO_MODULES_LOADED__ = true;

  var ProState = {
    activeTab: 'perf',
    smartAlerts: JSON.parse(localStorage.getItem('pro_smart_alerts') || '[]'),
    serverSignals: []
  };

  function getExistingData() {
    var titleEl = document.body.innerText.match(/GRÁFICO\s*[—-]\s*([A-Z0-9]+\/USDT)/i);
    var sym = (window.selPair || (titleEl && titleEl[1]) || 'ETH/USDT').toUpperCase();

    var currentPrice = 0;
    var priceMatch = document.body.innerText.match(/GRÁFICO\s*[—-]\s*[A-Z0-9]+\/USDT[\s\S]{0,60}?([\d\.]+,\d+)/i);
    if (priceMatch) {
      currentPrice = parseFloat(priceMatch[1].replace(/\./g, '').replace(',', '.'));
    }

    var realSignals = [];
    var lines = document.body.innerText.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(/^([A-Z0-9]+\/USDT)\s*[•·-]\s*(SUBIDA|QUEDA)/i);
      if (m) {
        var pair = m[1].toUpperCase();
        var dir = m[2].toUpperCase();
        var block = lines.slice(i, i + 5).join(' ');
        var statusMatch = block.match(/\b(WIN|LOSS|PENDENTE)\b/i);
        var confMatch = block.match(/(\d{2,3})%/);
        if (statusMatch) {
          realSignals.push({
            pair: pair,
            dir: dir,
            status: statusMatch[1].toUpperCase(),
            conf: confMatch ? Number(confMatch[1]) : 72
          });
        }
      }
    }

    var candles = Array.isArray(window.candles) ? window.candles : (window.S && Array.isArray(window.S.candles) ? window.S.candles : []);

    var banca = 10000;
    var bancaMatch = document.body.innerText.match(/Banca Virtual\s*([\d\.]+,\d+)/i);
    if (bancaMatch) {
      banca = parseFloat(bancaMatch[1].replace(/\./g, '').replace(',', '.')) || 10000;
    }

    return { sym: sym, currentPrice: currentPrice, realSignals: realSignals, candles: candles, banca: banca };
  }

  function syncServerSignals() {
    return fetch('/api/signals')
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (data && Array.isArray(data.signals)) {
          ProState.serverSignals = data.signals;
        }
      })
      .catch(function () {});
  }

  function mountUI() {
    if (document.getElementById('pro-hub-dock')) return;

    var dock = document.createElement('div');
    dock.id = 'pro-hub-dock';
    dock.style.cssText = 'position:fixed;bottom:74px;right:14px;z-index:99999;';
    dock.innerHTML = '<button class="pro-fab-btn" id="open-pro-hub" style="background:linear-gradient(135deg,#00e5a8,#00b8d4);color:#061018;border:none;border-radius:50px;padding:11px 16px;font-weight:800;font-size:12px;box-shadow:0 6px 20px rgba(0,229,168,0.4);cursor:pointer;">⚡ PRO CENTER</button>';
    document.body.appendChild(dock);

    var drawer = document.createElement('div');
    drawer.id = 'pro-drawer';
    drawer.innerHTML = [
      '<div class="pro-header">',
      '  <h2>⚡ TRADE AI PRO — CENTRAL AVANÇADA</h2>',
      '  <button class="pro-close" id="close-pro-hub">Fechar ✕</button>',
      '</div>',
      '<div class="pro-tabs">',
      '  <button class="pro-tab active" data-tab="perf">📊 Performance</button>',
      '  <button class="pro-tab" data-tab="market">🌐 Mercado</button>',
      '  <button class="pro-tab" data-tab="risk">🛡️ Risco/Retorno</button>',
      '  <button class="pro-tab" data-tab="ai">🧠 IA Avançada</button>',
      '  <button class="pro-tab" data-tab="alerts">🔔 Alertas IA</button>',
      '</div>',
      '<div class="pro-body" id="pro-content"></div>'
    ].join('');
    document.body.appendChild(drawer);

    document.getElementById('open-pro-hub').onclick = function () {
      drawer.classList.add('open');
      syncServerSignals().then(renderTab);
    };
    document.getElementById('close-pro-hub').onclick = function () {
      drawer.classList.remove('open');
    };

    var tabs = drawer.querySelectorAll('.pro-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].onclick = function () {
        for (var j = 0; j < tabs.length; j++) tabs[j].classList.remove('active');
        this.classList.add('active');
        ProState.activeTab = this.getAttribute('data-tab');
        renderTab();
      };
    }
  }

  function renderPerformance() {
    var data = getExistingData();
    var realSignals = data.realSignals;
    var closed = realSignals.filter(function (s) { return s.status === 'WIN' || s.status === 'LOSS'; });
    var wins = closed.filter(function (s) { return s.status === 'WIN'; }).length;
    var losses = closed.filter(function (s) { return s.status === 'LOSS'; }).length;
    var pendentes = realSignals.filter(function (s) { return s.status === 'PENDENTE'; }).length;
    var winRate = closed.length ? ((wins / closed.length) * 100).toFixed(1) : '0.0';

    var byPair = {};
    closed.forEach(function (s) {
      if (!byPair[s.pair]) byPair[s.pair] = { win: 0, total: 0 };
      byPair[s.pair].total++;
      if (s.status === 'WIN') byPair[s.pair].win++;
    });

    var pairKeys = Object.keys(byPair);
    var pairRows = pairKeys.length
      ? pairKeys.map(function (pair) {
          var st = byPair[pair];
          var rate = ((st.win / st.total) * 100).toFixed(0);
          var badgeClass = rate >= 60 ? 'pro-badge-up' : 'pro-badge-warn';
          return '<div class="pro-list-item"><strong>' + pair + '</strong><span>' + st.win + '/' + st.total + ' acertos</span><span class="pro-badge ' + badgeClass + '">' + rate + '%</span></div>';
        }).join('')
      : '<div style="font-size:12px;color:#8b9bb4;">Abra a aba <b>Alertas</b> uma vez para sincronizar o placar de WIN/LOSS.</div>';

    var historyRows = realSignals.slice(0, 8).map(function (s) {
      var cls = s.status === 'WIN' ? 'pro-badge-up' : (s.status === 'LOSS' ? 'pro-badge-down' : 'pro-badge-warn');
      return '<div class="pro-list-item"><span><b>' + s.pair + '</b> • ' + s.dir + '</span><span class="pro-badge ' + cls + '">' + s.status + ' (' + s.conf + '%)</span></div>';
    }).join('');

    return [
      '<div class="pro-card">',
      '  <h3>Placar Real da IA (Sinais Concluídos)</h3>',
      '  <div class="pro-grid-2">',
      '    <div class="pro-stat"><span>Taxa de Acerto</span><strong class="pro-up">' + winRate + '%</strong></div>',
      '    <div class="pro-stat"><span>Pendentes</span><strong class="pro-warn">' + pendentes + '</strong></div>',
      '    <div class="pro-stat"><span>Total WIN</span><strong class="pro-up">' + wins + '</strong></div>',
      '    <div class="pro-stat"><span>Total LOSS</span><strong class="pro-down">' + losses + '</strong></div>',
      '  </div>',
      '</div>',
      '<div class="pro-card"><h3>Precisão por Criptomoeda</h3>' + pairRows + '</div>',
      '<div class="pro-card"><h3>Histórico Recente de Previsões</h3>' + (historyRows || '<div style="font-size:12px;color:#8b9bb4;">Nenhum sinal lido ainda.</div>') + '</div>'
    ].join('');
  }

  function renderMarketIntel() {
    var data = getExistingData();
    var sym = data.sym;
    var currentPrice = data.currentPrice;
    var candles = data.candles;

    var altasMatch = document.body.innerText.match(/Em Alta \(24h\)\s*(\d+)/i);
    var baixasMatch = document.body.innerText.match(/Em Baixa \(24h\)\s*(\d+)/i);
    var emAlta = altasMatch ? Number(altasMatch[1]) : 0;
    var emBaixa = baixasMatch ? Number(baixasMatch[1]) : 0;
    var total = emAlta + emBaixa;
    var sentimento = total > 0 ? (emAlta > emBaixa ? 'COMPRADOR' : 'VENDEDOR') : 'NEUTRO';

    var suporte = currentPrice ? currentPrice * 0.992 : 0;
    var resistencia = currentPrice ? currentPrice * 1.008 : 0;
    var volStatus = 'Moderada';

    if (candles.length >= 15) {
      var recent = candles.slice(-25);
      suporte = Math.min.apply(null, recent.map(function (c) { return Number(c.l || c.low || suporte); }));
      resistencia = Math.max.apply(null, recent.map(function (c) { return Number(c.h || c.high || resistencia); }));
      var rangePct = ((resistencia - suporte) / (suporte || 1)) * 100;
      volStatus = rangePct > 1.5 ? 'Alta (' + rangePct.toFixed(2) + '%)' : 'Moderada (' + rangePct.toFixed(2) + '%)';
    }

    return [
      '<div class="pro-card">',
      '  <h3>Raio-X do Mercado — ' + sym + '</h3>',
      '  <div class="pro-grid-2">',
      '    <div class="pro-stat"><span>Força Global 24h</span><strong class="' + (emAlta >= emBaixa ? 'pro-up' : 'pro-down') + '">' + sentimento + '</strong></div>',
      '    <div class="pro-stat"><span>Volatilidade</span><strong class="pro-warn">' + volStatus + '</strong></div>',
      '    <div class="pro-stat"><span>Suporte Estimado</span><strong class="pro-up">$' + suporte.toFixed(4) + '</strong></div>',
      '    <div class="pro-stat"><span>Resistência Estimada</span><strong class="pro-down">$' + resistencia.toFixed(4) + '</strong></div>',
      '  </div>',
      '</div>',
      '<div class="pro-card">',
      '  <h3>Fluxo Atual</h3>',
      '  <div class="pro-list-item"><span>Moeda Selecionada</span><strong>' + sym + '</strong></div>',
      '  <div class="pro-list-item"><span>Cotação Atual</span><strong>$' + currentPrice.toFixed(4) + '</strong></div>',
      '  <div class="pro-list-item"><span>Ativos 24h</span><span>' + emAlta + ' ↑ / ' + emBaixa + ' ↓</span></div>',
      '</div>'
    ].join('');
  }

  function renderRiskManager() {
    var data = getExistingData();
    var sym = data.sym;
    var entry = data.currentPrice || 1000;
    var banca = data.banca;

    setTimeout(function () {
      var btn = document.getElementById('pro-calc-risk');
      if (btn) {
        btn.onclick = function () {
          var cap = parseFloat(document.getElementById('pro-banca').value) || 1000;
          var riskPct = parseFloat(document.getElementById('pro-risco-pct').value) || 1;
          var slPct = parseFloat(document.getElementById('pro-sl-pct').value) || 0.5;
