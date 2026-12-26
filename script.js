// CoinBridge — currency converter with live rates (Frankfurter API, no key needed).
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);

  const API = 'https://api.frankfurter.dev/v2/rates';
  const CACHE_KEY = 'cb.rates.v1';
  const CACHE_MAX_AGE = 60 * 60 * 1000; // re-download after 1 hour

  const CURRENCIES = [
    { code: 'INR', name: 'Indian Rupee', flag: '🇮🇳' },
    { code: 'USD', name: 'US Dollar', flag: '🇺🇸' },
    { code: 'EUR', name: 'Euro', flag: '🇪🇺' },
    { code: 'CAD', name: 'Canadian Dollar', flag: '🇨🇦' },
    { code: 'GBP', name: 'British Pound', flag: '🇬🇧' },
    { code: 'AED', name: 'UAE Dirham', flag: '🇦🇪' },
    { code: 'AUD', name: 'Australian Dollar', flag: '🇦🇺' },
    { code: 'SGD', name: 'Singapore Dollar', flag: '🇸🇬' },
    { code: 'JPY', name: 'Japanese Yen', flag: '🇯🇵' },
    { code: 'CHF', name: 'Swiss Franc', flag: '🇨🇭' }
  ];
  const byCode = Object.fromEntries(CURRENCIES.map((c) => [c.code, c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } }
  };

  const state = {
    from: store.get('cb.from', 'USD'),
    to: store.get('cb.to', 'INR'),
    amount: 100,
    usdRates: null, // { CODE: units per 1 USD }
    date: '',
    days: 30
  };
  const el = {
    amount: $('#amount'), sym: $('#fromSym'), big: $('#big'), fromLine: $('#fromLine'), rateLine: $('#rateLine'),
    live: $('#live'), liveText: $('#liveText'), error: $('#error'), all: $('#all'), allTitle: $('#allTitle'),
    chart: $('#chart'), chartTitle: $('#chartTitle'), chartMeta: $('#chartMeta'), toast: $('#toast')
  };

  // ---------- formatting ----------
  const locale = (code) => (code === 'INR' ? 'en-IN' : 'en-US');
  function money(value, code, opts = {}) {
    const digits = value !== 0 && Math.abs(value) < 1 ? 4 : code === 'JPY' ? 0 : 2;
    return new Intl.NumberFormat(locale(code), { style: 'currency', currency: code, maximumFractionDigits: digits, minimumFractionDigits: Math.min(2, digits), ...opts }).format(value);
  }
  const plain = (v, code) => new Intl.NumberFormat(locale(code), { maximumFractionDigits: v < 1 ? 6 : 4 }).format(v);
  function symbolOf(code) {
    const parts = new Intl.NumberFormat(locale(code), { style: 'currency', currency: code }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value || code;
  }

  let toastT = 0;
  function toast(t) {
    el.toast.textContent = t;
    el.toast.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.toast.classList.remove('show'), 1900);
  }

  // ---------- rates ----------
  async function fetchJSON(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  /** Latest rates with USD as base. The API returns [{date, base, quote, rate}, …]. */
  async function loadRates(force = false) {
    const cached = store.get(CACHE_KEY, null);
    if (cached && !force) {
      state.usdRates = cached.rates;
      state.date = cached.date;
      setLive(Date.now() - cached.savedAt < CACHE_MAX_AGE ? 'live' : 'cached', cached);
      convert();
      renderAll();
      if (Date.now() - cached.savedAt < CACHE_MAX_AGE) return;
    } else {
      setLive('loading');
    }
    try {
      const quotes = CURRENCIES.map((c) => c.code).filter((c) => c !== 'USD').join(',');
      const data = await fetchJSON(`${API}?base=USD&quotes=${quotes}`);
      const rows = Array.isArray(data) ? data : [];
      if (!rows.length) throw new Error('No rates in the response');
      const rates = { USD: 1 };
      let date = '';
      rows.forEach((r) => { rates[r.quote] = r.rate; if (!date || r.date > date) date = r.date; });
      state.usdRates = rates;
      state.date = date;
      const saved = { rates, date, savedAt: Date.now() };
      store.set(CACHE_KEY, saved);
      setLive('live', saved);
      el.error.hidden = true;
      if (force) toast('Rates updated');
    } catch (err) {
      if (state.usdRates) {
        setLive('cached', store.get(CACHE_KEY, null));
        if (force) toast('Could not refresh, using saved rates');
      } else {
        setLive('error');
        el.error.hidden = false;
        el.error.innerHTML = `Could not load exchange rates (${err.message}). Check your internet connection and <button class="link" id="retry">try again</button>.`;
        $('#retry').addEventListener('click', () => loadRates(true));
      }
    }
    convert();
    renderAll();
  }

  function setLive(kind, info) {
    el.live.dataset.state = kind;
    const when = info?.date ? new Date(`${info.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    el.liveText.textContent = {
      loading: 'Loading rates…',
      live: `Live rates · ${when}`,
      cached: `Saved rates · ${when}`,
      error: 'Offline'
    }[kind];
  }

  /** how many `to` you get for 1 `from` */
  function rate(from, to) {
    const r = state.usdRates;
    if (!r || !r[from] || !r[to]) return null;
    return r[to] / r[from];
  }

  // ---------- converter ----------
  function parseAmount() {
    const v = parseFloat(String(el.amount.value).replace(/[, ]/g, ''));
    return isFinite(v) && v >= 0 ? v : 0;
  }

  let shown = 0;
  let animRaf = 0;
  function convert() {
    state.amount = parseAmount();
    const { from, to, amount } = state;
    el.sym.textContent = symbolOf(from);
    el.fromLine.textContent = `${money(amount, from)} =`;
    const r = rate(from, to);
    if (r === null) {
      el.big.textContent = '—';
      el.rateLine.textContent = `1 ${from} = — ${to}`;
      return;
    }
    const target = amount * r;
    // count-up animation from the old number to the new one
    cancelAnimationFrame(animRaf);
    const start = shown;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 450);
      const e = 1 - Math.pow(1 - k, 3);
      shown = start + (target - start) * e;
      el.big.innerHTML = `${money(shown, to)} <small>${byCode[to].flag}</small>`;
      if (k < 1) animRaf = requestAnimationFrame(step);
    };
    animRaf = requestAnimationFrame(step);
    el.rateLine.innerHTML = `1 ${from} = <b>${plain(r, to)}</b> ${to} &nbsp;·&nbsp; 1 ${to} = ${plain(1 / r, from)} ${from}`;
    renderAll();
  }

  function renderAll() {
    const { from, amount } = state;
    el.allTitle.textContent = `${money(amount, from)} in other currencies`;
    if (!state.usdRates) { el.all.innerHTML = ''; return; }
    el.all.innerHTML = CURRENCIES.filter((c) => c.code !== from).map((c, i) => {
      const r = rate(from, c.code);
      return `<button class="all-item ${c.code === state.to ? 'on' : ''}" data-code="${c.code}" style="--i:${i}">
        <span class="flag">${c.flag}</span>
        <span class="all-name"><b>${c.code}</b><small>${c.name}</small></span>
        <span class="all-val">${r === null ? '—' : money(amount * r, c.code)}</span>
      </button>`;
    }).join('');
  }
  el.all.addEventListener('click', (e) => {
    const b = e.target.closest('.all-item');
    if (!b) return;
    setPair(state.from, b.dataset.code);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ---------- custom currency dropdowns ----------
  function buildSelect(root, side) {
    root.innerHTML = `
      <button class="sel-btn" aria-haspopup="listbox" aria-expanded="false"></button>
      <div class="sel-pop" role="listbox" hidden>
        <label class="sel-search"><svg class="i"><use href="#i-search"/></svg><input placeholder="Search currency" aria-label="Search currency" /></label>
        <ul></ul>
      </div>`;
    const btn = root.querySelector('.sel-btn');
    const pop = root.querySelector('.sel-pop');
    const input = pop.querySelector('input');
    const list = pop.querySelector('ul');
    const renderList = () => {
      const q = input.value.trim().toLowerCase();
      list.innerHTML = CURRENCIES.filter((c) => !q || `${c.code} ${c.name}`.toLowerCase().includes(q)).map((c) =>
        `<li role="option" tabindex="-1" data-code="${c.code}" class="${c.code === state[side] ? 'on' : ''}"><span class="flag">${c.flag}</span><b>${c.code}</b><span>${c.name}</span></li>`).join('') || '<li class="none">No match</li>';
    };
    const open = () => {
      document.querySelectorAll('.sel-pop').forEach((p) => { p.hidden = true; p.previousElementSibling.setAttribute('aria-expanded', 'false'); });
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      input.value = '';
      renderList();
      input.focus();
    };
    const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', () => (pop.hidden ? open() : close()));
    input.addEventListener('input', renderList);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { close(); btn.focus(); }
      if (e.key === 'Enter') { const first = list.querySelector('li[data-code]'); if (first) first.click(); }
    });
    list.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-code]');
      if (!li) return;
      const code = li.dataset.code;
      close();
      if (side === 'from') setPair(code, code === state.to ? state.from : state.to);
      else setPair(code === state.from ? state.to : state.from, code);
    });
    document.addEventListener('click', (e) => { if (!root.contains(e.target)) close(); });
    root.paint = () => {
      const c = byCode[state[side]];
      btn.innerHTML = `<span class="flag">${c.flag}</span><span class="sel-text"><b>${c.code}</b><small>${c.name}</small></span><svg class="i"><use href="#i-down"/></svg>`;
    };
  }
  const fromSel = $('#fromSel');
  const toSel = $('#toSel');
  buildSelect(fromSel, 'from');
  buildSelect(toSel, 'to');

  function setPair(from, to) {
    state.from = from;
    state.to = to;
    store.set('cb.from', from);
    store.set('cb.to', to);
    fromSel.paint();
    toSel.paint();
    $('#result').classList.remove('flip');
    void $('#result').offsetWidth;
    $('#result').classList.add('flip');
    convert();
    loadChart();
  }

  $('#swap').addEventListener('click', (e) => {
    const b = e.currentTarget;
    b.classList.toggle('turned');
    setPair(state.to, state.from);
  });
  el.amount.addEventListener('input', () => {
    // allow digits, one dot and commas only
    const clean = el.amount.value.replace(/[^\d.,]/g, '').replace(/(\..*)\./g, '$1');
    if (clean !== el.amount.value) el.amount.value = clean;
    convert();
  });
  el.amount.addEventListener('blur', () => {
    const v = parseAmount();
    el.amount.value = new Intl.NumberFormat(locale(state.from), { maximumFractionDigits: 2 }).format(v);
  });
  el.amount.addEventListener('focus', () => { el.amount.value = String(parseAmount()); el.amount.select(); });
  $('#quick').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    el.amount.value = new Intl.NumberFormat(locale(state.from)).format(Number(b.dataset.v));
    convert();
  });
  $('#copyRes').addEventListener('click', () => {
    const r = rate(state.from, state.to);
    if (r === null) return;
    const text = `${money(state.amount, state.from)} = ${money(state.amount * r, state.to)}`;
    navigator.clipboard?.writeText(text).then(() => toast('Copied: ' + text), () => toast(text));
  });
  $('#refresh').addEventListener('click', () => { loadRates(true); loadChart(true); });

  // ---------- 30-day trend chart (SVG, no library) ----------
  const chartCache = {};
  const iso = (d) => d.toISOString().slice(0, 10);
  async function loadChart(force = false) {
    const { from, to, days } = state;
    el.chartTitle.textContent = `${from} → ${to}`;
    const key = `${from}-${to}-${days}`;
    if (chartCache[key] && !force) return drawChart(chartCache[key]);
    el.chart.innerHTML = '<p class="chart-msg">Loading trend…</p>';
    el.chartMeta.textContent = '';
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    try {
      const data = await fetchJSON(`${API}?base=${from}&quotes=${to}&from=${iso(start)}&to=${iso(end)}`);
      const pts = (Array.isArray(data) ? data : []).filter((r) => r.quote === to).map((r) => ({ date: r.date, v: r.rate })).sort((a, b) => (a.date < b.date ? -1 : 1));
      if (pts.length < 2) throw new Error('not enough data');
      chartCache[key] = pts;
      if (state.from === from && state.to === to && state.days === days) drawChart(pts);
    } catch {
      el.chart.innerHTML = '<p class="chart-msg">Trend is not available right now.</p>';
    }
  }

  function drawChart(pts) {
    const W = 640, H = 220, P = { l: 8, r: 8, t: 18, b: 26 };
    const vals = pts.map((p) => p.v);
    let min = Math.min(...vals), max = Math.max(...vals);
    const padV = (max - min) * 0.15 || max * 0.01;
    min -= padV; max += padV;
    const x = (i) => P.l + (i / (pts.length - 1)) * (W - P.l - P.r);
    const y = (v) => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
    // smooth line through the points (Catmull-Rom → Bezier)
    const xy = pts.map((p, i) => [x(i), y(p.v)]);
    let d = `M${xy[0][0]},${xy[0][1]}`;
    for (let i = 0; i < xy.length - 1; i++) {
      const p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
    }
    const area = `${d} L${xy[xy.length - 1][0]},${H - P.b} L${xy[0][0]},${H - P.b} Z`;
    const first = vals[0], last = vals[vals.length - 1];
    const change = ((last - first) / first) * 100;
    const up = change >= 0;
    const fmtDate = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const hi = Math.max(...vals), lo = Math.min(...vals);
    el.chartMeta.innerHTML = `
      <span class="now">${plain(last, state.to)} ${state.to}</span>
      <span class="chg ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(change).toFixed(2)}% in ${state.days} days</span>
      <span class="hl">High ${plain(hi, state.to)} · Low ${plain(lo, state.to)}</span>`;
    el.chart.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="${up ? 'up' : 'down'}" role="img" aria-label="${state.from} to ${state.to} over ${state.days} days">
        <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g1"/><stop offset="1" class="g2"/></linearGradient></defs>
        ${[0.25, 0.5, 0.75].map((k) => `<line x1="0" x2="${W}" y1="${P.t + k * (H - P.t - P.b)}" y2="${P.t + k * (H - P.t - P.b)}" class="grid"/>`).join('')}
        <path d="${area}" class="area"/>
        <path d="${d}" class="line" pathLength="1"/>
        <line class="cursor" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" />
        <circle class="pt" r="5" cx="${xy[xy.length - 1][0]}" cy="${xy[xy.length - 1][1]}"/>
      </svg>
      <div class="axis"><span>${fmtDate(pts[0].date)}</span><span>${fmtDate(pts[Math.floor(pts.length / 2)].date)}</span><span>${fmtDate(pts[pts.length - 1].date)}</span></div>
      <div class="tip" hidden></div>`;
    const svg = el.chart.querySelector('svg');
    const tip = el.chart.querySelector('.tip');
    const pt = svg.querySelector('.pt');
    const cursor = svg.querySelector('.cursor');
    const move = (clientX) => {
      const r = svg.getBoundingClientRect();
      const rel = ((clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(pts.length - 1, Math.round(((rel - P.l) / (W - P.l - P.r)) * (pts.length - 1))));
      pt.setAttribute('cx', xy[i][0]);
      pt.setAttribute('cy', xy[i][1]);
      cursor.setAttribute('x1', xy[i][0]);
      cursor.setAttribute('x2', xy[i][0]);
      cursor.style.opacity = 1;
      tip.hidden = false;
      tip.innerHTML = `<b>${plain(pts[i].v, state.to)} ${state.to}</b><span>${fmtDate(pts[i].date)}</span>`;
      const px = (xy[i][0] / W) * r.width;
      tip.style.left = `${Math.max(50, Math.min(r.width - 50, px))}px`;
      tip.style.top = `${(xy[i][1] / H) * r.height}px`;
    };
    svg.addEventListener('pointermove', (e) => move(e.clientX));
    svg.addEventListener('pointerleave', () => {
      tip.hidden = true;
      cursor.style.opacity = 0;
      pt.setAttribute('cx', xy[xy.length - 1][0]);
      pt.setAttribute('cy', xy[xy.length - 1][1]);
    });
  }
  $('#range').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.days = Number(b.dataset.days);
    $('#range').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    loadChart();
  });

  // ---------- start ----------
  if (!byCode[state.from]) state.from = 'USD';
  if (!byCode[state.to] || state.to === state.from) state.to = state.from === 'INR' ? 'USD' : 'INR';
  fromSel.paint();
  toSel.paint();
  el.amount.value = '100';
  loadRates();
  loadChart();
})();
