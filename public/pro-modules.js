/* TRADE AI PRO - MODULOS PROFISSIONAIS INDEPENDENTES */
(function () {
  function initProCenter() {
    const main = document.querySelector('main');
    const nav = document.querySelector('nav');
    if (!main || !nav || document.getElementById('tab-pro')) return;

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/pro-styles.css';
    document.head.appendChild(link);

    const btn = document.createElement('button');
    btn.id = 'nav-pro-btn';
    btn.textContent = 'Pro Center';
    btn.onclick = function () {
      if (typeof switchTab === 'function') switchTab('pro', btn);
      refreshProData();
    };
    nav.appendChild(btn);

    const sec = document.createElement('section');
    sec.id = 'tab-pro';
    sec.className = 'tab';
    sec.innerHTML = [
      '<div class="card">',
      '  <div class="ctitle"><span>1. AI Performance Center</span><span id="proPerfBadge" class="pro-tag">REAL-TIME</span></div>',
      '  <div class="pro-grid" style="margin-bottom:8px">',
      '    <div class="pro-box"><div class="pro-label">Precisao Geral (WIN)</div><div id="proWinRate" class="pro-val up">--%</div></div>',
      '    <div class="pro-box"><div class="pro-label">Sinais Auditados</div><div id="proTotalSig" class="pro-val">0</div></div>',
      '  </div>',
      '  <div class="pro-label" style="margin-bottom:4px">Desempenho por Criptomoeda:</div>',
      '  <div id="proCoinStats" class="muted" style="font-size:12px">Carregando historico real...</div>',
      '</div>',
      '<div class="card">',
      '  <div class="ctitle"><span>2. Inteligencia de Mercado (<span id="proCurPair">BTC/USDT</span>)</span><span id="proVolRegime" class="pro-tag">ANALISANDO</span></div>',
      '  <div class="pro-grid" style="margin-bottom:8px">',
      '    <div class="pro-box"><div class="pro-label">Resistencia (Topo)</div><div id="proResLevel" class="pro-val down">--</div></div>',
      '    <div class="pro-box"><div class="pro-label">Suporte (Fundo)</div><div id="proSupLevel" class="pro-val up">--</div></div>',
      '    <div class="pro-box"><div class="pro-label">Volatilidade (Range)</div><div id="proAtrPct" class="pro-val">--%</div></div>',
      '    <div class="pro-box"><div class="pro-label">Forca de Volume</div><div id="proVolPower" class="pro-val">--</div></div>',
      '  </div>',
      '</div>',
      '<div class="card">',
      '  <div class="ctitle"><span>3. Gestao de Risco Liquida (Binance)</span><span id="proRRBadge" class="pro-tag ok">R:R 1:2.0</span></div>',
      '  <div class="pro-grid" style="margin-bottom:8px">',
      '    <div><label class="pro-label">Entrada (USDT)</label><input id="proInAmt" type="number" value="100" oninput="window.calcProNetRisk()"></div>',
      '    <div><label class="pro-label">Perfil Taxa Binance</label><select id="proFeeType" onchange="window.calcProNetRisk()"><option value="0.20">Spot Padrao (0.10% x2)</option><option value="0.15">Spot c/ BNB (0.075% x2)</option><option value="0.10">Futuros Taker (0.05% x2)</option></select></div>',
      '  </div>',
      '  <div class="pro-grid" style="margin-bottom:8px">',
      '    <div><label class="pro-label">Alvo Gain (%)</label><input id="proInTp" type="number" value="2.0" step="0.1" oninput="window.calcProNetRisk()"></div>',
      '    <div><label class="pro-label">Stop Loss (%)</label><input id="proInSl" type="number" value="1.0" step="0.1" oninput="window.calcProNetRisk()"></div>',
      '  </div>',
      '  <div class="pro-grid">',
      '    <div class="pro-box"><div class="pro-label">Lucro Liquido Real</div><div id="proNetWin" class="pro-val up">--</div></div>',
      '    <div class="pro-box"><div class="pro-label">Perda Real (+Taxas/Slip)</div><div id="proNetLoss" class="pro-val down">--</div></div>',
      '  </div>',
      '</div>',
      '<div class="card">',
      '  <div class="ctitle"><span>4. Auditoria IA e Sinais Contraditorios</span><span id="proConflictTag" class="pro-tag">VERIFICANDO</span></div>',
      '  <div id="proAuditText" style="font-size:12px;line-height:1.5;margin-bottom:8px">Analisando alinhamento entre tempos graficos...</div>',
      '  <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid #1c2740;padding-top:8px">',
      '    <span style="font-size:12px">Alerta Automatico de Alta Volatilidade</span>',
      '    <button id="btnProVolAlert" onclick="window.toggleProVolAlert()">Ativar Alerta</button>',
      '  </div>',
      '</div>'
    ].join('');
    main.appendChild(sec);

    let proVolAlertOn = false;
    let lastVolAlertTime = 0;

    window.toggleProVolAlert = function () {
      proVolAlertOn = !proVolAlertOn;
      const b = document.getElementById('btnProVolAlert');
      b.textContent = proVolAlertOn ? 'Alerta: ATIVO' : 'Ativar Alerta';
      b.classList.toggle('active', proVolAlertOn);
      if (proVolAlertOn && typeof speak === 'function') speak('Alerta inteligente de volatilidade ativado');
    };

    window.calcProNetRisk = function () {
      const amt = +document.getElementById('proInAmt').value || 0;
      const feePct = +document.getElementById('proFeeType').value || 0.20;
      const tpPct = +document.getElementById('proInTp').value || 0;
      const slPct = +document.getElementById('proInSl').value || 0;
      const totalFrictionPct = feePct + 0.05;

      const netWin = amt * ((tpPct - totalFrictionPct) / 100);
      const netLoss = amt * ((slPct + totalFrictionPct) / 100);
      const rr = netLoss > 0 ? (netWin / netLoss).toFixed(2) : '0.00';

      document.getElementById('proNetWin').textContent = (netWin >= 0 ? '+' : '') + netWin.toFixed(2) + ' USDT';
      document.getElementById('proNetLoss').textContent = '-' + netLoss.toFixed(2) + ' USDT';
      const rrBadge = document.getElementById('proRRBadge');
      rrBadge.textContent = 'R:R 1:' + rr;
      rrBadge.className = 'pro-tag ' + (+rr >= 1.5 ? 'ok' : (+rr >= 1 ? 'warn' : 'bad'));
    };

    async function refreshProData() {
      const pairLabel = (typeof selPair === 'string' ? selPair : 'BTCUSDT').replace('USDT', '/USDT');
      document.getElementById('proCurPair').textContent = pairLabel;
      window.calcProNetRisk();

      try {
        const res = await fetch('/api/signals');
        const data = await res.json();
        const list = Array.isArray(data.signals) ? data.signals : new Array();
        const closed = list.filter(x => x.status === 'WIN' || x.status === 'LOSS');
        const wins = closed.filter(x => x.status === 'WIN').length;
        const rate = closed.length ? Math.round((wins / closed.length) * 100) : 0;

        document.getElementById('proWinRate').textContent = closed.length ? rate + '%' : 'Aguardando';
        document.getElementById('proTotalSig').textContent = wins + 'W / ' + (closed.length - wins) + 'L (' + list.length + ' total)';

        const byCoin = {};
        closed.forEach(s => {
          if (!byCoin[s.pair]) byCoin[s.pair] = { w: 0, t: 0 };
          byCoin[s.pair].t++;
          if (s.status === 'WIN') byCoin[s.pair].w++;
        });
        const coinsHtml = Object.keys(byCoin).map(p => {
          const c = byCoin[p];
          const r = Math.round((c.w / c.t) * 100);
          return '<div class="pro-row"><strong>' + p + '</strong><span>' + c.w + '/' + c.t + ' WIN (<strong class="' + (r >= 60 ? 'up' : 'down') + '">' + r + '%</strong>)</span></div>';
        }).join('');
        document.getElementById('proCoinStats').innerHTML = coinsHtml || 'Ainda nao ha operacoes encerradas para estatistica por moeda.';
      } catch (e) {}

      if (typeof candles !== 'undefined' && Array.isArray(candles) && candles.length >= 20) {
        const slice = candles.slice(-25);
        const highs = slice.map(c => c.h);
        const lows = slice.map(c => c.l);
        const vols = slice.map(c => c.v || 0);
        const resLvl = Math.max(...highs);
        const supLvl = Math.min(...lows);
        const curPrice = slice.at(-1).c;
        const rangePct = supLvl > 0 ? (((resLvl - supLvl) / supLvl) * 100) : 0;

        const avgVol = vols.slice(0, -1).reduce((a, b) => a + b, 0) / Math.max(1, vols.length - 1);
        const curVol = vols.at(-1);
        const volRatio = avgVol > 0 ? (curVol / avgVol) : 1;

        const f = typeof fmt === 'function' ? fmt : (v => v.toFixed(2));
        document.getElementById('proResLevel').textContent = f(resLvl);
        document.getElementById('proSupLevel').textContent = f(supLvl);
        document.getElementById('proAtrPct').textContent = rangePct.toFixed(2) + '%';
        document.getElementById('proVolPower').textContent = volRatio.toFixed(2) + 'x media';

        const regTag = document.getElementById('proVolRegime');
        if (rangePct > 1.2) { regTag.textContent = 'ALTA VOLATILIDADE'; regTag.className = 'pro-tag bad'; }
        else if (rangePct > 0.45) { regTag.textContent = 'TENDENCIA ATIVA'; regTag.className = 'pro-tag ok'; }
        else { regTag.textContent = 'CONSOLIDACAO'; regTag.className = 'pro-tag warn'; }

        if (proVolAlertOn && volRatio >= 2.0 && Date.now() - lastVolAlertTime > 300000) {
          lastVolAlertTime = Date.now();
          if (typeof speak === 'function') speak('Alerta de explosao de volume em ' + pairLabel);
        }

        const c5Up = curPrice > slice.at(-5).c;
        let c15Up = c5Up;
        if (typeof candles15 !== 'undefined' && Array.isArray(candles15) && candles15.length >= 10) {
          c15Up = candles15.at(-1).c > candles15.at(-5).c;
        }
        const distRes = ((resLvl - curPrice) / curPrice) * 100;
        const distSup = ((curPrice - supLvl) / curPrice) * 100;

        const cTag = document.getElementById('proConflictTag');
        const notes = new Array();
        if (c5Up !== c15Up) {
          cTag.textContent = 'SINAL CONTRADITORIO';
          cTag.className = 'pro-tag bad';
          notes.push('<div>Conflito detectado: o grafico atual esta indo contra a tendencia de 15m.</div>');
        } else {
          cTag.textContent = 'CONFLUENCIA CONFIRMADA';
          cTag.className = 'pro-tag ok';
          notes.push('Alinhamento limpo: fluxo curto e tendencia de 15m na mesma direcao.');
        }
        notes.push('Distancia ate Resistencia: ' + distRes.toFixed(2) + '% | Suporte: ' + distSup.toFixed(2) + '%.');
        if (distRes < 0.15 && c5Up) notes.push('Cuidado: preco colado na resistencia.');
        if (distSup < 0.15 && !c5Up) notes.push('Cuidado: preco colado no suporte.');

        document.getElementById('proAuditText').innerHTML = notes.join(' - ');
      }
    }

    setInterval(function () {
      if (document.getElementById('tab-pro').classList.contains('active')) refreshProData();
    }, 10000);
    setTimeout(refreshProData, 2500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initProCenter);
  else initProCenter();
})();
