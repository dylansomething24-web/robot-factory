// Robot Factory screen: picture, tabs, touch and saving. The rules live in engine.js.
{
const $ = i => document.getElementById(i), VERSION = 'Early version 2', KEY = 'robotfactory-save';
const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const money = v => '$' + (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString() : (Math.round(v * 100) / 100).toString().replace(/\.(\d)$/, '.$10'));
const days = d => !isFinite(d) ? 'never' : d < 1 ? 'under a day' : d < 1.5 ? 'about 1 day' : 'about ' + Math.round(d) + ' days';
const secs = s => Math.ceil(s) + ' s';
const B = D.BOTS, P = D.PARTS, GR = D.GRADES;
let S, tab = 'build', sel = {}, mk = {}, ask = null, savedAt = 0, over = null;

// ---------- saving: this device, every few seconds and when you leave
function load() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.txt) return G.unpack(o.txt); } catch { } return null; }
function save() { try { localStorage.setItem(KEY, JSON.stringify({ txt: G.pack(S), at: Date.now() })); savedAt = Date.now(); } catch { } }
S = load() || G.newGame();

// ---------- tiny DOM patcher, so buttons and inputs stay put while numbers tick
function patch(a, b) {
  const an = [...a.childNodes], bn = [...b.childNodes];
  bn.forEach((y, i) => {
    const x = an[i];
    if (!x) { a.appendChild(y.cloneNode(true)); return; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || (x.nodeType === 1 && x.getAttribute('data-k') !== y.getAttribute('data-k'))) { a.replaceChild(y.cloneNode(true), x); return; }
    if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
    if (x.nodeType !== 1) return;
    const focused = x === document.activeElement;
    for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
    for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value && !(focused && at.name === 'value')) x.setAttribute(at.name, at.value);
    if (x.tagName === 'BUTTON') x.disabled = y.hasAttribute('disabled');
    patch(x, y);
    if (x.tagName === 'INPUT' && !focused && y.hasAttribute('value') && x.value !== y.getAttribute('value')) x.value = y.getAttribute('value');
    if (x.tagName === 'SELECT' && !focused) { const o = y.querySelector('option[selected]'); if (o) x.value = o.getAttribute('value'); }
  });
  while (a.childNodes.length > bn.length) a.removeChild(a.lastChild);
}
function morph(el, html) { const t = document.createElement('template'); t.innerHTML = html; patch(el, t.content); }
function morphSvg(el, inner) { const t = document.createElement('template'); t.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg">' + inner + '</svg>'; patch(el, t.content.firstChild); }

// ---------- toasts
function toast(txt, kind = '') { const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = txt; $('toasts').appendChild(d); setTimeout(() => d.remove(), kind === 'bad' ? 4200 : 3000); while ($('toasts').children.length > 3) $('toasts').firstChild.remove(); }
function act(err, okTxt) { if (err) toast(err, 'bad'); else if (okTxt) toast(okTxt, 'good'); draw(); save(); }

// ---------- the picture
function botArt(x, y, bp, done, s = 1) {
  // a robot drawn from the parts it has so far: frame, motor (wheels), power (battery), brain (head), tool (arm)
  const has = k => done.includes(k), o = [];
  const st = 'fill="none" stroke="#fff" stroke-width="' + (1.6 / s) + '" stroke-linejoin="round"';
  o.push('<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')" ' + st + '>');
  if (has('F')) o.push('<rect x="-11" y="-22" width="22" height="18" rx="3"/>');
  else o.push('<rect x="-11" y="-22" width="22" height="18" rx="3" stroke-dasharray="2 3" opacity=".5"/>');
  if (has('M')) o.push('<circle cx="-6" cy="-1" r="3.5"/><circle cx="6" cy="-1" r="3.5"/>');
  if (has('P')) o.push('<rect x="-5" y="-17" width="10" height="8" rx="1"/><path d="M-1 -15 L-3 -12 H1 L-1 -10"/>');
  if (bp !== 'clean' && bp !== 'helper' || has('B')) { if (has('B')) o.push('<rect x="-7" y="-33" width="14" height="10" rx="3"/><circle cx="-3" cy="-28" r="1.3" fill="#ff7a1a" stroke="none"/><circle cx="3" cy="-28" r="1.3" fill="#ff7a1a" stroke="none"/>'); }
  if (has('T')) o.push('<path d="M11 -16 H18 V-8 M16 -8 H20"/>');
  if (bp === 'clean' && has('F')) o.push('<path d="M-11 -5 H11" stroke-dasharray="2 2"/>');
  o.push('</g>'); return o.join('');
}
function person(x, y, busy) {
  return '<g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><circle cx="' + x + '" cy="' + (y - 30) + '" r="5"/><path d="M' + x + ' ' + (y - 25) + ' V' + (y - 10) + ' M' + x + ' ' + (y - 10) + ' L' + (x - 5) + ' ' + y + ' M' + x + ' ' + (y - 10) + ' L' + (x + 5) + ' ' + y + ' M' + x + ' ' + (y - 21) + ' L' + (x + (busy ? 10 : 6)) + ' ' + (y - (busy ? 18 : 13)) + ' M' + x + ' ' + (y - 21) + ' L' + (x - 6) + ' ' + (y - 13) + '"/></g>';
}
function marker(x, y, i, lvl) { return '<g data-a="warn" data-x="' + i + '" style="cursor:pointer"><circle cx="' + x + '" cy="' + y + '" r="9" fill="' + (lvl > 1 ? '#ff7a1a' : '#ffd166') + '"/><text x="' + x + '" y="' + (y + 5) + '" text-anchor="middle" font-size="14" font-weight="700" fill="#0b3266">!</text></g>'; }
let W = [];
function picture() {
  W = G.warnings(S);
  if (G.inW(S)) return workshopPicture();
  const o = ['<g fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M8 182 V62 L180 16 L352 62 V182"/><path d="M0 182 H360" stroke-width="1.4"/></g>'];
  const lab = (x, y, t) => '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-size="10" fill="rgba(255,255,255,.75)">' + esc(t) + '</text>';
  // order board on the wall
  o.push('<g data-a="go" data-x="orders" style="cursor:pointer"><rect x="22" y="70" width="52" height="38" fill="rgba(11,50,102,.6)" stroke="#fff" stroke-width="1.5"/>');
  S.orders.slice(0, 4).forEach((x, i) => o.push('<rect x="' + (27 + i * 12) + '" y="76" width="9" height="12" fill="' + (x.supplied ? '#ff7a1a' : '#fff') + '"/>'));
  S.taken.slice(0, 4).forEach((x, i) => o.push('<rect x="' + (27 + i * 12) + '" y="92" width="9" height="12" fill="#7fe0a8"/>'));
  o.push(lab(48, 66, 'Orders') + '</g>');
  // parts shelf
  const fill = G.partCount(S) / G.shelfCap(S);
  o.push('<g data-a="go" data-x="supplies" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="1.5"><rect x="22" y="122" width="52" height="58"/><path d="M22 141 H74 M22 160 H74"/></g>');
  for (let i = 0; i < Math.round(fill * 9); i++) o.push('<rect x="' + (26 + (i % 3) * 16) + '' + '" y="' + (128 + Math.floor(i / 3) * 19) + '" width="12" height="10" fill="rgba(255,255,255,.85)"/>');
  o.push(lab(48, 118, 'Parts ' + G.partCount(S) + '/' + G.shelfCap(S)) + '</g>');
  // benches
  const n = G.slots(S), bx = n === 2 ? [118, 196] : [150];
  let youAt = null;
  bx.forEach((x, i) => {
    const r = S.bench[i];
    o.push('<g data-a="go" data-x="build" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="2"><path d="M' + (x - 34) + ' 150 H' + (x + 34) + ' M' + (x - 28) + ' 150 V180 M' + (x + 28) + ' 150 V180"/></g>');
    if (r) {
      const done = r.steps.slice(0, r.cur); o.push(botArt(x, 148, r.bp, done, 1.15));
      if (r.by) { const f = 1 - r.left / r.total; o.push('<rect x="' + (x - 26) + '" y="160" width="52" height="5" fill="rgba(255,255,255,.2)"/><rect x="' + (x - 26) + '" y="160" width="' + (52 * f).toFixed(1) + '" height="5" fill="#ff7a1a"/>'); if (r.by === 'you') youAt = x - 44; }
    }
    o.push(lab(x, 176, 'Bench ' + (n > 1 ? i + 1 : '')) + '</g>');
    const wi = W.findIndex(w => w.at === 'bench' + i); if (wi >= 0) o.push(marker(x + 36, 140, wi, W[wi].lvl));
  });
  // helpers stand by the bench at their step
  S.helpers.forEach((h, i) => { const x = bx[0] - 52 + i * 0 + (n === 2 ? 0 : 0), y = 150 - i * 0; const hx = (n === 2 ? 157 : 150) + (i ? 40 : -40) ; o.push('<g data-a="go" data-x="build" style="cursor:pointer">' + botArt(hx, 120, 'helper', ['F', 'M', 'P', 'T', 'B'], .8) + lab(hx, 84, (h.retrain ? 'retraining' : G.stepName(h.step))) + '</g>'); const wi = W.findIndex(w => w.at === 'helper' + h.id); if (wi >= 0) o.push(marker(hx - 18, 100, wi, 1)); });
  // part-making bench
  if (S.lv.make >= 1) {
    o.push('<g data-a="go" data-x="supplies" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="1.6"><rect x="250" y="146" width="40" height="8"/><path d="M254 154 V180 M286 154 V180"/><circle cx="270" cy="138" r="7" stroke-dasharray="4 3"/></g>');
    if (S.making) { const f = 1 - S.making.left / S.making.total; o.push('<rect x="250" y="160" width="' + (40 * f).toFixed(1) + '" height="4" fill="#ff7a1a"/>'); youAt = 238; }
    o.push(lab(270, 176, 'Make parts') + '</g>');
  }
  // market window
  o.push('<g data-a="go" data-x="market" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="1.5"><rect x="296" y="78" width="46" height="' + (16 + G.marketCap(S) * 17) + '"/></g>');
  for (let i = 0; i < G.marketCap(S); i++) { const l = S.listed[i]; o.push('<path d="M300 ' + (98 + i * 17) + ' H338" stroke="#fff" stroke-width="1"/>'); if (l) o.push(botArt(319, 97 + i * 17, l.bp, B[l.bp].slots + 'X', .5)); }
  o.push(lab(319, 74, 'Market ' + S.listed.length + '/' + G.marketCap(S)) + '</g>');
  const mi = W.findIndex(w => w.at === 'market'); if (mi >= 0) o.push(marker(342, 80, mi, W[mi].lvl));
  const oi = W.findIndex(w => w.at === 'orders'); if (oi >= 0) o.push(marker(74, 72, oi, W[oi].lvl));
  const hb = W.findIndex(w => w.at === 'helperbay'); if (hb >= 0) o.push(marker(180, 60, hb, 2));
  const ti = W.findIndex(w => w.at === 'top'); if (ti >= 0) o.push(marker(180, 36, ti, 2));
  // you
  o.push(person(youAt ?? (bx[bx.length - 1] + 50), 180, youAt != null));
  return o.join('');
}

// the Workshop: a line of stations, one per step, plus extras; robots move down the line
function workshopPicture() {
  const o = ['<g fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M6 182 V58 L46 40 V58 L86 40 V58 L126 40 V58 L166 40 V58 L206 40 V58 L246 40 V58 L286 40 V58 L326 40 V58 L354 46 V182"/><path d="M0 182 H360" stroke-width="1.4"/></g>'];
  const lab = (x, y, t, sz = 10) => '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-size="' + sz + '" fill="rgba(255,255,255,.75)">' + esc(t) + '</text>';
  const mark = (at, x, y) => { const i = W.findIndex(w => w.at === at); if (i >= 0) o.push(marker(x, y, i, W[i].lvl)); };
  // order board and parts shelf on the left wall
  o.push('<g data-a="go" data-x="orders" style="cursor:pointer"><rect x="16" y="70" width="52" height="36" fill="rgba(11,50,102,.6)" stroke="#fff" stroke-width="1.5"/>');
  S.orders.slice(0, 4).forEach((x, i) => o.push('<rect x="' + (21 + i * 12) + '" y="75" width="9" height="11" fill="' + (x.supplied ? '#ff7a1a' : '#fff') + '"/>'));
  S.taken.slice(0, 4).forEach((x, i) => o.push('<rect x="' + (21 + i * 12) + '" y="90" width="9" height="11" fill="#7fe0a8"/>'));
  o.push(lab(42, 66, 'Orders') + '</g>'); mark('orders', 68, 72);
  const fill = Math.min(1, G.partCount(S) / G.shelfCap(S));
  o.push('<g data-a="go" data-x="supplies" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="1.5"><rect x="16" y="124" width="52" height="56"/><path d="M16 142 H68 M16 161 H68"/></g>');
  for (let i = 0; i < Math.round(fill * 9); i++) o.push('<rect x="' + (20 + (i % 3) * 16) + '" y="' + (129 + Math.floor(i / 3) * 19) + '" width="12" height="10" fill="rgba(255,255,255,.85)"/>');
  o.push(lab(42, 120, 'Parts ' + G.partCount(S) + '/' + G.shelfCap(S)) + '</g>');
  // part bench and salvage table on the back wall
  const mh = S.helpers.find(h => h.step === 'make');
  o.push('<g data-a="go" data-x="supplies" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="1.5"><rect x="92" y="72" width="44" height="7"/><path d="M96 79 V90 M132 79 V90"/></g>');
  const mk0 = S.making || (mh && mh.busy); if (mk0) o.push('<rect x="92" y="82" width="' + (44 * (1 - mk0.left / mk0.total)).toFixed(1) + '" height="3" fill="#ff7a1a"/>');
  if (mh) o.push(botArt(126, 70, 'helper', ['F', 'M', 'P', 'T', 'B'], .5));
  o.push(lab(114, 100, 'Make parts', 9) + '</g>');
  if (mh) mark('helper' + mh.id, 142, 66);
  if (S.lv2.salvage >= 1) {
    const T = S.salv.table;
    o.push('<g data-a="go" data-x="supplies" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="1.5"><rect x="190" y="72" width="48" height="7"/><path d="M194 79 V90 M234 79 V90"/>' + (T || S.salv.owned.length ? '<path d="M200 72 L206 62 L214 68 L222 60 L228 72" stroke-dasharray="3 2"/>' : '') + '</g>');
    if (T) o.push('<rect x="190" y="82" width="' + (48 * (1 - T.left / T.total)).toFixed(1) + '" height="3" fill="#ff7a1a"/>');
    o.push(lab(214, 100, 'Salvage' + (S.salv.owned.length ? ' +' + S.salv.owned.length : ''), 9) + '</g>'); mark('salvage', 244, 66);
  }
  // the line
  const st = G.stations(S), x0 = 80, x1 = 288, w = (x1 - x0) / st.length;
  o.push('<path d="M' + x0 + ' 156 H' + x1 + '" stroke="#fff" stroke-width="1" stroke-dasharray="4 3"/>');
  let youAt = null;
  st.forEach((s, i) => {
    const cx = x0 + w * (i + .5);
    o.push('<g data-a="go" data-x="build" style="cursor:pointer"><g fill="none" stroke="#fff" stroke-width="1.6"><path d="M' + (cx - w / 2 + 2) + ' 152 H' + (cx + w / 2 - 2) + ' M' + (cx - w / 2 + 5) + ' 152 V180 M' + (cx + w / 2 - 5) + ' 152 V180"/></g>');
    const r = S.bench.find(r => r.st === i);
    if (r) { o.push(botArt(cx, 150, r.bp, r.steps.slice(0, r.cur), Math.min(.85, w / 26))); if (r.by) { o.push('<rect x="' + (cx - w / 2 + 3) + '" y="162" width="' + ((w - 6) * (1 - r.left / r.total)).toFixed(1) + '" height="4" fill="#ff7a1a"/>'); if (r.by === 'you') youAt = cx; } if (r.need) o.push('<text x="' + (cx + w / 2 - 3) + '" y="146" text-anchor="end" font-size="12" fill="#ffd166">…</text>'); }
    o.push(lab(cx, 190, s === 'X' ? '✓' : s, 9) + '</g>');
    mark('st' + i, cx, 113);
  });
  // helpers stand over the first station of their step
  const seen = {};
  S.helpers.filter(h => h.step !== 'make').forEach(h => { const i = st.indexOf(h.step); if (i < 0) return; const k = seen[h.step] = (seen[h.step] || 0) + 1; const cx = x0 + w * (i + .5) + (k - 1) * 8; o.push('<g data-a="go" data-x="build" style="cursor:pointer">' + botArt(cx, 172, 'helper', ['F', 'M', 'P', 'T', 'B'], .4) + (h.retrain ? lab(cx, 158, '…', 9) : '') + '</g>'); });
  // market window
  const cap = G.marketCap(S), rh = Math.min(15, 96 / cap);
  o.push('<g data-a="go" data-x="market" style="cursor:pointer"><rect x="298" y="70" width="46" height="' + (12 + cap * rh).toFixed(1) + '" fill="none" stroke="#fff" stroke-width="1.5"/>');
  for (let i = 0; i < cap; i++) { const l = S.listed[i]; o.push('<path d="M302 ' + (80 + i * rh).toFixed(1) + ' H340" stroke="#fff" stroke-width="1"/>'); if (l) o.push(botArt(321, 79 + i * rh, l.bp, B[l.bp].slots + 'X', Math.min(.45, rh / 32))); }
  o.push(lab(321, 66, 'Market ' + S.listed.length + '/' + cap) + '</g>'); mark('market', 344, 72);
  mark('top', 180, 30); mark('helperbay', 180, 50);
  o.push(person(youAt != null ? youAt - Math.max(10, w / 2) : 74, 180, youAt != null));
  return o.join('');
}

// ---------- tabs
const TABS = [['build', 'Build'], ['orders', 'Orders'], ['market', 'Market'], ['supplies', 'Supplies'], ['upgrades', 'Upgrades']];
const upKeys = () => G.inW(S) ? Object.keys(D.WORKSHOP.up) : Object.keys(D.UPGRADES);
const dot = t => ({ build: W.some(w => /^bench|helper|^st/.test(w.at) && w.lvl > 1), orders: S.orders.some(o => o.supplied) || W.some(w => w.at === 'orders'), market: W.some(w => w.at === 'market' && w.lvl > 1), supplies: false, upgrades: upKeys().some(k => G.nextCost(S, k) != null && !G.upgradeBlock(S, k) && S.cash >= G.nextCost(S, k) + 150) || (G.maxed(S) && !(G.inW(S) ? S.moved2 : S.moved)) })[t];
function nav() { return TABS.map(([k, n]) => '<button data-a="tab" data-x="' + k + '" class="' + (tab === k ? 'on' : '') + '" aria-pressed="' + (tab === k) + '">' + n + (dot(k) ? '<i></i>' : '') + '</button>').join(''); }

const lvDots = (lv, max = 3) => '<span class="lv">' + [1, 2, 3].slice(0, max).map(i => '<i class="' + (i <= lv ? 'on' : '') + '"></i>').join('') + '</span>';
function gradeOf(g) { const v = Object.values(g); return v.every(x => x >= 1) ? 'standard' : v.some(x => x >= 1) ? 'mixed' : 'cheap'; }

function buildTab() {
  if (G.inW(S)) return workshopBuild();
  const o = [];
  if (S.t < 300 && !S.st.built && !S.st0.built && !S.log.some(l => /finished/.test(l.txt))) o.push('<div class="card"><h3>How it works</h3><p class="dim">Start a robot, then tap to start each step. You can only do one step at a time, so while one runs, check Orders and Market. Finished robots go to an order (reputation) or the market (money). The slowest step sets your pace.</p></div>');
  for (let i = 0; i < G.slots(S); i++) o.push(benchCard(i));
  if (S.making) o.push('<div class="card" data-k="mk"><div class="row sb"><h3>Making a ' + P[S.making.p].name + '</h3><span class="dim">' + secs(S.making.left) + '</span></div><div class="bar"><i style="width:' + (100 * (1 - S.making.left / S.making.total)).toFixed(1) + '%"></i></div><div class="row"><button class="ghost" data-a="cancelMake">Cancel (materials back)</button></div></div>');
  if (S.lv.helper >= 1) o.push(helperCard());
  return o.join('');
}
function benchCard(i) {
  const r = S.bench[i], o = ['<div class="card" data-k="bench' + i + (r ? 'r' + r.id : 'e') + '">'];
  const title = G.slots(S) > 1 ? 'Bench ' + (i + 1) : 'Workbench';
  if (r) {
    const ord = r.order != null && S.taken.find(x => x.id === r.order);
    o.push('<div class="row sb"><h3>' + title + ': ' + B[r.bp].name + '</h3><span class="badge ' + (ord ? 'good' : 'ok') + '">' + (ord ? 'For an order' + (ord.supplied ? ', their parts' : '') : B[r.bp].helper ? 'Helper for you' : 'For the market') + '</span></div>');
    o.push('<div class="chain">' + r.steps.map((s, k) => { const h = S.helpers.find(h => h.step === s); const cls = k < r.cur ? 'done' : k === r.cur ? 'cur' : ''; const w = k === r.cur && r.by ? (100 * (1 - r.left / r.total)).toFixed(1) : 0; return '<span class="chip ' + cls + (h ? ' help' : '') + '">' + G.stepName(s) + (s !== 'X' && r.g[s] ? '★' : '') + (w ? '<b style="width:' + w + '%"></b>' : '') + '</span>'; }).join('') + '</div>');
    const s = r.steps[r.cur], h = S.helpers.find(h => h.step === s);
    if (r.by) o.push('<p class="dim">' + (r.by === 'you' ? 'You’re doing the ' : 'Your helper is doing the ') + G.stepName(s) + ' step: ' + secs(r.left) + ' left.</p>');
    else if (h && !h.retrain) o.push('<p class="dim">Your helper will pick up the ' + G.stepName(s) + ' step as soon as it’s free.</p>');
    else {
      const busy = G.youBusy(S), t = G.stepTime(S, s, r.g[s] || 0, 'you');
      o.push('<button class="go" data-a="step" data-x="' + i + '"' + (busy ? ' disabled' : '') + '>Start ' + G.stepName(s) + ' (' + secs(t) + ')</button>' + (busy ? '<p class="dim">Your hands are busy with another step.</p>' : '') + (h && h.retrain ? '<p class="dim">Your ' + G.stepName(s) + ' helper is retraining, so this one is yours for now.</p>' : ''));
    }
    o.push('<div class="row"><button class="ghost" data-a="cancel" data-x="' + i + '">' + (r.supplied ? 'Stop (parts go back to the customer)' : 'Cancel (parts back)') + '</button></div>');
  } else o.push(startPicker(i, title + ': start a robot'));
  o.push('</div>'); return o.join('');
}
// pick a robot, its order and part grades, then start it (Garage bench i, or 'w' for the Workshop line)
function startPicker(i, heading) {
  const o = [];
  {
    const c = sel[i] || (sel[i] = { bp: 'clean', g: {}, order: null });
    const bps = Object.keys(B).filter(b => (!B[b].helper || S.lv.helper >= 1) && (B[b].stage || 0) <= (S.stage || 0) + 1);
    o.push('<h3>' + heading + '</h3>');
    o.push('<div class="pick">' + bps.map(b => { const ok = G.unlocked(S, b); return '<button data-a="pickbp" data-x="' + i + '" data-y="' + b + '" class="' + (c.bp === b ? 'on' : '') + '"' + (ok ? '' : ' disabled') + '>' + B[b].name + (ok ? '' : ' · rep ' + B[b].rep) + '</button>'; }).join('') + '</div>');
    const fits = S.taken.filter(x => x.bp === c.bp && x.left - S.bench.filter(r => r && r.order === x.id).length > 0);
    if (c.order != null && !fits.some(x => x.id === c.order)) c.order = null;
    if (c.order == null && !c.manual && fits.length) c.order = fits[0].id; // a taken order comes first unless you chose the market
    if (!B[c.bp].helper) o.push('<label class="row"><span class="dim">For</span><select data-c="pickorder" data-x="' + i + '"><option value=""' + (c.order == null ? ' selected' : '') + '>The market</option>' + fits.map(x => '<option value="' + x.id + '"' + (c.order === x.id ? ' selected' : '') + '>Order: ' + x.left + ' left, ' + money(x.price) + ' each' + (x.supplied ? ' (their parts)' : '') + (x.grade ? ', standard' : '') + '</option>').join('') + '</select></label>');
    const ord = c.order != null && S.taken.find(x => x.id === c.order);
    if (ord && ord.grade) for (const s of B[c.bp].slots) c.g[s] = Math.max(c.g[s] || 0, ord.grade);
    if (B[c.bp].minGrade) for (const s of B[c.bp].slots) c.g[s] = Math.max(c.g[s] || 0, B[c.bp].minGrade);
    if (!G.unlocked(S, c.bp)) { o.push('<p class="dim">' + (B[c.bp].stage > (S.stage || 0) ? 'Comes with the Workshop.' : 'Opens at reputation ' + B[c.bp].rep + '.') + '</p>'); return o.join(''); }
    if (S.lv.tools >= 2) o.push('<div class="pick">' + [...B[c.bp].slots].map(s => '<button data-a="grade" data-x="' + i + '" data-y="' + s + '" class="' + ((c.g[s] || 0) ? 'on' : '') + '">' + P[s].name + ((c.g[s] || 0) ? ' ★' : '') + '</button>').join('') + '</div><p class="dim">Tap a part for standard grade (★): worth more, slower to install.</p>');
    const g = {}; for (const s of B[c.bp].slots) g[s] = c.g[s] || 0;
    const val = G.value(c.bp, g, B[c.bp].helper ? 1 : G.quality(S));
    if (ord && ord.supplied) o.push('<p class="dim">The customer brings the parts. You earn ' + money(ord.price) + ' for the work.</p><button class="go" data-a="start" data-x="' + i + '">Start</button>');
    else {
      const miss = G.missing(S, c.bp, g), cost = G.missingCost(S, c.bp, g);
      o.push('<p class="dim">' + [...B[c.bp].slots].map(s => P[s].name + (g[s] ? '★' : '') + ' ' + (S.parts[s + g[s]] > 0 ? '✓' : '')).join(' · ') + '</p>');
      o.push('<p>' + (B[c.bp].helper ? 'Helper speed ×' + G.helperSpeed(g).toFixed(2) + ' (better parts, faster helper)' : 'Worth about ' + money(val)) + '</p>');
      const lineFull = i === 'w' && G.freeStation(S, 'F') < 0;
      o.push(miss.length ? '<button class="go" data-a="start" data-x="' + i + '"' + (S.cash < cost || lineFull ? ' disabled' : '') + '>Buy missing parts (' + money(cost) + ') and start</button>' + (S.cash < cost ? '<p class="bad">Not enough money for the missing parts.</p>' : '') : '<button class="go" data-a="start" data-x="' + i + '"' + (lineFull ? ' disabled' : '') + '>Start with parts on hand</button>');
      if (lineFull) o.push('<p class="dim">The Frame station is busy. Start the next robot when it moves on.</p>');
      if (B[c.bp].minGrade) o.push('<p class="dim">' + B[c.bp].name + 's always use standard parts.</p>');
    }
  }
  return o.join('');
}
function workshopBuild() {
  const o = [];
  if (S.moved2) o.push('<div class="card"><h3>You bought the Small Factory</h3><p class="dim">The Small Factory is the next build. Your workshop keeps running until then.</p></div>');
  if (!S.wSeen) o.push('<div class="card" data-k="wintro"><h3>Welcome to the Workshop</h3><p class="dim">Everything came with you. Robots now move down a line of stations, one per step, so several are built at once. Tap any step no helper covers. Build a helper for every step: that’s what the Small Factory needs, and it’s how the line ends up running itself.</p><div class="row"><button class="ghost" data-a="wseen">Got it</button></div></div>');
  o.push('<div class="card" data-k="wstart">' + startPicker('w', 'Start a robot on the line') + '</div>');
  const st = G.stations(S);
  for (const r of S.bench) {
    const ord = r.order != null && S.taken.find(x => x.id === r.order), s = r.steps[r.cur];
    const h = S.helpers.find(h => h.step === s);
    const c = ['<div class="card" data-k="r' + r.id + '"><div class="row sb"><h3>' + B[r.bp].name + '</h3><span class="badge ' + (ord ? 'good' : 'ok') + '">' + (ord ? 'For an order' + (ord.supplied ? ', their parts' : '') : B[r.bp].helper ? 'Helper for you' : 'For the market') + '</span></div>'];
    c.push('<div class="chain">' + r.steps.map((x, k) => { const hh = S.helpers.find(h => h.step === x); const cls = k < r.cur ? 'done' : k === r.cur ? 'cur' : ''; const wd = k === r.cur && r.by ? (100 * (1 - r.left / r.total)).toFixed(1) : 0; return '<span class="chip ' + cls + (hh ? ' help' : '') + '">' + G.stepName(x) + (x !== 'X' && r.g[x] ? '★' : '') + (wd ? '<b style="width:' + wd + '%"></b>' : '') + '</span>'; }).join('') + '</div>');
    if (r.need) c.push('<p class="hot">Waiting for a free ' + G.stepName(s) + ' station' + (st.filter(x => x === s).length < 2 ? '. An extra ' + G.stepName(s) + ' station (Stations upgrade) would clear this.' : '.') + '</p>');
    else if (r.by) c.push('<p class="dim">' + (r.by === 'you' ? 'You’re doing the ' : 'A helper is doing the ') + G.stepName(s) + ' step: ' + secs(r.left) + ' left.</p>');
    else if (h && !h.retrain) c.push('<p class="dim">A helper will pick up the ' + G.stepName(s) + ' step as soon as it’s free.</p>');
    else { const busy = G.youBusy(S), t = G.stepTime(S, s, r.g[s] || 0, 'you'); c.push('<button class="go" data-a="wstep" data-x="' + r.id + '"' + (busy ? ' disabled' : '') + '>Start ' + G.stepName(s) + ' (' + secs(t) + ')</button>' + (busy ? '<p class="dim">Your hands are busy with another step.</p>' : '')); }
    c.push('<div class="row"><button class="ghost" data-a="wcancel" data-x="' + r.id + '">' + (r.supplied ? 'Stop (parts go back to the customer)' : 'Cancel (parts back)') + '</button></div></div>');
    o.push(c.join(''));
  }
  if (S.making) o.push('<div class="card" data-k="mk"><div class="row sb"><h3>Making a ' + P[S.making.p].name + '</h3><span class="dim">' + secs(S.making.left) + '</span></div><div class="bar"><i style="width:' + (100 * (1 - S.making.left / S.making.total)).toFixed(1) + '%"></i></div><div class="row"><button class="ghost" data-a="cancelMake">Cancel (materials back)</button></div></div>');
  o.push(helperCard());
  if (S.extra.length) {
    const steps = D.ORDER.split('').concat('X');
    o.push('<div class="card" data-k="extra"><h3>Extra stations</h3><p class="dim">Put them on your slowest steps. You can move one while it’s empty.</p>' + S.extra.map((x, i) => '<label class="row"><span>Extra station ' + (i + 1) + '</span><select data-c="extra" data-x="' + i + '">' + steps.map(s => '<option value="' + s + '"' + (s === x ? ' selected' : '') + '>' + G.stepName(s) + '</option>').join('') + '</select></label>').join('') + '</div>');
  }
  o.push('<div class="card"><h3>Line</h3><p class="dim">' + st.map(s => G.stepName(s)).join(' → ').replace(/(Test).*/, '$1') + (S.extra.length ? ' · extras: ' + S.extra.map(G.stepName).join(', ') : '') + '. The slowest step sets the pace; tap Numbers to see it.</p></div>');
  return o.join('');
}
function helperCard() {
  const o = ['<div class="card" data-k="helpers"><div class="row sb"><h3>Helpers</h3><span class="dim">Room for ' + G.bays(S) + '</span></div>'];
  if (!S.helpers.length) o.push('<p class="dim">Build a Helper on the bench, then give it a step. It does that step by itself, forever.</p>');
  const steps = D.ORDER.split('').concat('X').concat(G.makeHelperOK(S) ? ['make'] : []);
  for (const h of S.helpers) o.push('<div class="row sb" data-k="h' + h.id + '"><span>Helper ×' + (h.sp * G.hMul(S)).toFixed(2) + ' on <b>' + G.stepName(h.step) + '</b>' + (h.step === 'make' ? ' <select data-c="hpart" data-x="' + h.id + '" aria-label="Part to make">' + D.ORDER.split('').flatMap(p => [0, 1].filter(g => !g || S.lv.tools >= 2).map(g => '<option value="' + p + g + '"' + ((h.part || 'F') === p && (h.pg || 0) === g ? ' selected' : '') + '>' + P[p].name + (g ? ' ★' : '') + '</option>')).join('') + '</select>' : '') + (h.retrain ? ' <span class="badge warn">retraining ' + Math.ceil(h.retrain / D.DAY * 10) / 10 + ' day</span>' : '') + '</span><span class="row"><select data-c="retrain" data-x="' + h.id + '" aria-label="Retrain to step">' + steps.map(s => '<option value="' + s + '"' + (s === h.step ? ' selected' : '') + '>' + G.stepName(s) + '</option>').join('') + '</select><button class="ghost" data-a="sellh" data-x="' + h.id + '">Sell ' + money(Math.round(h.value * .7)) + '</button></span></div>');
  if (S.helpers.length) o.push('<p class="dim">Changing a helper’s step retrains it: one day, idle meanwhile.</p>');
  for (const r of S.done.filter(d => B[d.bp].helper)) o.push('<div class="row" data-k="d' + r.id + '"><span>New helper ×' + G.helperSpeed(r.g).toFixed(2) + ' ready.</span><select data-c="hstep" data-x="' + r.id + '" aria-label="Step">' + steps.map(s => '<option value="' + s + '"' + (s === (sel['h' + r.id] || 'B') ? ' selected' : '') + '>' + G.stepName(s) + '</option>').join('') + '</select><button class="go" data-a="keeph" data-x="' + r.id + '"' + (S.helpers.length >= G.bays(S) ? ' disabled' : '') + '>Put to work</button><button class="ghost" data-a="scrap" data-x="' + r.id + '">Take apart (parts back)</button></div>');
  o.push('</div>'); return o.join('');
}

function ordersTab() {
  const o = [];
  if (S.taken.length) {
    o.push('<h2>Your orders</h2>');
    for (const x of S.taken) {
      const left = (x.dueAt - S.t) / D.DAY, total = x.due, match = S.done.filter(d => d.bp === x.bp && (!x.grade || Object.values(d.g).every(g => g >= x.grade)));
      o.push('<div class="card" data-k="t' + x.id + '"><div class="row sb"><h3>' + x.left + ' of ' + x.qty + ' ' + B[x.bp].name + (x.qty > 1 ? 's' : '') + '</h3><span class="' + (left < 1.5 ? 'hot' : 'dim') + '">' + (left < 1 ? 'Due today' : 'Due in ' + Math.ceil(left) + ' days') + '</span></div><div class="bar"><i style="width:' + Math.max(0, 100 * (1 - left / total)).toFixed(1) + '%"></i></div><p class="dim">' + money(x.price) + ' each' + (x.grade ? ' · standard parts' : '') + (x.supplied ? ' · they bring the parts' : '') + ' · on time: +' + D.BOARD.repOn + ' reputation each</p><div class="row">' + (match.length && !x.supplied ? '<button class="go" data-a="deliver" data-x="' + x.id + '" data-y="' + match[0].id + '">Deliver a finished one</button>' : '') + '<button class="ghost" data-a="drop" data-x="' + x.id + '">Drop (−' + D.BOARD.repMiss + ' reputation)</button></div></div>');
    }
  }
  o.push('<h2>Order board</h2><p class="dim">A new order about every ' + (G.inW(S) ? D.WORKSHOP.board.every : D.BOARD.every) + ' days. Ones you leave go after ' + D.BOARD.life + ' days. Missing a deadline costs ' + D.BOARD.repMiss + ' reputation; no money lost.</p>');
  if (!S.orders.length) o.push('<p class="dim">The board is empty. A new order is coming.</p>');
  for (const x of S.orders) {
    const r = G.rating(S, x);
    o.push('<div class="card" data-k="o' + x.id + '"><div class="row sb"><h3>' + x.qty + ' ' + B[x.bp].name + (x.qty > 1 ? 's' : '') + '</h3><span class="badge ' + r.cls + '">' + r.label + '</span></div><p>' + money(x.price) + ' each · ' + money(x.price * x.qty) + ' total · ' + x.due + ' days</p><p class="dim">' + (x.supplied ? '<span class="hot">The customer brings the parts.</span> ' : '') + (x.grade ? 'Standard parts required. ' : '') + (x.big ? 'Big order, pays 10% extra. ' : '') + 'Rating counts the orders you already took.</p><div class="row"><button class="go" data-a="take" data-x="' + x.id + '">Take it</button></div></div>');
  }
  return o.join('');
}

const PRESETS = [[-0.1, 'Quick sale'], [0, 'Value'], [0.1, '+10%'], [0.2, '+20%'], [0.35, '+35%'], [0.5, '+50%'], [0.75, '+75%'], [1, 'Double']];
function marketTab() {
  const o = ['<h2>Buyers this season (' + D.SEASONS[G.seasonOf(S)] + ')</h2><div class="card"><table><thead><tr><th>Robot</th><th class="n">Sold</th><th class="n">Buyers</th><th>Note</th></tr></thead><tbody>'];
  for (const b of D.SELLABLE.filter(b => (B[b].stage || 0) <= (S.stage || 0))) { const cap = G.capNow(S, b), n = S.sold[b] + S.listed.filter(l => l.bp === b).length; o.push('<tr><td>' + B[b].name + '</td><td class="n">' + S.sold[b] + '</td><td class="n">' + cap + '</td><td class="' + (n >= cap ? 'hot' : 'dim') + '">' + (n >= cap ? 'Out of buyers: ' + D.OVER_CAP + '× slower' : (cap - n) + ' left') + '</td></tr>'); }
  o.push('</tbody></table><p class="dim">Buyers come back every season.</p></div>');
  o.push('<h2>Your shelves ' + S.listed.length + '/' + G.marketCap(S) + '</h2>');
  if (!S.listed.length) o.push('<p class="dim">Nothing listed.</p>');
  for (const l of S.listed) o.push('<div class="card" data-k="l' + l.id + '"><div class="row sb"><h3>' + B[l.bp].name + ' at ' + money(l.price) + '</h3><span class="' + (isFinite(l.left) ? 'dim' : 'bad') + '">' + (isFinite(l.left) ? 'Sells in ' + days(l.left) : 'Won’t sell past double') + '</span></div>' + (isFinite(l.left) ? '<div class="bar"><i style="width:' + (100 * (1 - l.left / l.total)).toFixed(1) + '%"></i></div>' : '') + '<p class="dim">Worth ' + money(l.value) + ' · ' + Math.round(100 * (l.price / l.value - 1)) + '% over</p><div class="row"><button class="ghost" data-a="price" data-x="' + l.id + '" data-y="-0.05">Lower 5%</button><button class="ghost" data-a="price" data-x="' + l.id + '" data-y="0.05">Raise 5%</button><button class="ghost" data-a="unlist" data-x="' + l.id + '">Take off</button></div></div>');
  const ready = S.done.filter(d => !B[d.bp].helper);
  if (ready.length) o.push('<h2>Finished robots</h2>');
  for (const r of ready) {
    const over = S.sold[r.bp] + S.listed.filter(l => l.bp === r.bp).length >= G.capNow(S, r.bp);
    const m = mk[r.id] ?? (over ? 0 : 0.2), price = Math.round(r.value * (1 + m)), t = G.sellTime(S, r.bp, r.value, price);
    const full = S.listed.length >= G.marketCap(S) && t > 0;
    o.push('<div class="card" data-k="r' + r.id + '"><div class="row sb"><h3>' + B[r.bp].name + '</h3><span class="dim">Worth ' + money(r.value) + ' · ' + gradeOf(r.g) + ' parts</span></div><div class="pick">' + PRESETS.map(([v, n]) => '<button data-a="mk" data-x="' + r.id + '" data-y="' + v + '" class="' + (Math.abs(v - m) < 1e-9 ? 'on' : '') + '">' + n + '</button>').join('') + '</div><p><b>' + money(price) + '</b> · ' + (t === 0 ? 'sells right away' : 'sells in ' + days(t)) + (over && t > 0 ? ' <span class="hot">(out of buyers this season)</span>' : '') + '</p>');
    const fits = S.taken.filter(x => x.bp === r.bp && !x.supplied && (!x.grade || Object.values(r.g).every(g => g >= x.grade)));
    o.push('<div class="row"><button class="go" data-a="list" data-x="' + r.id + '"' + (full ? ' disabled' : '') + '>' + (t === 0 ? 'Sell now' : 'List it') + '</button>' + (fits.length ? '<button data-a="deliver" data-x="' + fits[0].id + '" data-y="' + r.id + '">Deliver to an order</button>' : '') + '</div>' + (full ? '<p class="hot">Market shelves are full. Wait for a sale, lower a price, or upgrade Market shelves.</p>' : '') + '</div>');
  }
  return o.join('');
}

function suppliesTab() {
  const o = [];
  if (G.inW(S) && S.lv2.salvage >= 1) o.push(salvageCard());
  o.push('<h2>Materials ' + G.matCount(S) + '/' + G.matBin(S) + '</h2><div class="card"><table><thead><tr><th>Item</th><th class="n">Have</th><th class="n">Price</th><th></th></tr></thead><tbody>');
  for (const m in D.MATS) { const p = G.matPrice(S, m), base = D.MATS[m].price; o.push('<tr data-k="m' + m + '"><td>' + D.MATS[m].name + '</td><td class="n">' + S.mats[m] + '</td><td class="n ' + (p > base * 1.04 ? 'hot' : p < base * .97 ? 'good' : '') + '">' + money(p) + '</td><td><div class="row"><button data-a="bm" data-x="' + m + '" data-y="1">+1</button><button data-a="bm" data-x="' + m + '" data-y="5">+5</button><button class="ghost" data-a="sm" data-x="' + m + '"' + (S.mats[m] ? '' : ' disabled') + '>Sell</button></div></td></tr>'); }
  if (S.alloy) o.push('<tr data-k="alloy"><td>Alloy (rare)</td><td class="n">' + S.alloy + '</td><td class="n">—</td><td><button class="ghost" data-a="alloy">Sell ' + money(D.SALVAGE.alloySell) + '</button></td></tr>');
  o.push('</tbody></table><p class="dim">Prices move with the seasons, and big buys push the price up a little for a few days. Materials never sell out.' + (S.alloy ? ' Alloy is for rare parts in the Small Factory.' : '') + '</p></div>');
  o.push('<h2>Parts ' + G.partCount(S) + '/' + G.shelfCap(S) + '</h2><div class="card"><table><thead><tr><th>Part</th><th class="n">Have</th><th class="n">Buy</th><th></th></tr></thead><tbody>');
  for (const p of D.ORDER) for (let g = 0; g < GR.length; g++) {
    if (g && S.lv.tools < 2) continue;
    const can = G.canMakePart(S, p), need = G.matsFor(p, g);
    o.push('<tr data-k="p' + p + g + '"><td>' + P[p].name + (g ? ' ★' : '') + '</td><td class="n">' + S.parts[p + g] + '</td><td class="n">' + money(G.partPrice(p, g)) + '</td><td><div class="row"><button data-a="bp" data-x="' + p + '" data-y="' + g + '">Buy</button>' + (S.lv.make >= 1 ? '<button data-a="make" data-x="' + p + '" data-y="' + g + '"' + (can && !G.youBusy(S) ? '' : ' disabled') + '>' + (can ? 'Make' : 'Make: later level') + '</button>' : '') + '<button class="ghost" data-a="sp" data-x="' + p + '" data-y="' + g + '"' + (S.parts[p + g] ? '' : ' disabled') + '>Sell</button></div>' + (S.lv.make >= 1 && can ? '<div class="dim">' + Object.keys(need).map(m => need[m] + ' ' + D.MATS[m].name.toLowerCase()).join(', ') + ' · ' + secs(P[p].t * GR[g].time * D.MAKE_TIME) + ' of your time</div>' : '') + '</td></tr>');
  }
  o.push('</tbody></table><p class="dim">' + (S.lv.make >= 1 ? 'Making a part costs about 30% less than buying, but uses your hands.' : 'Part-making opens at reputation ' + D.UPGRADES.make.rep + ' in Upgrades.') + ' Spare parts sell back at ' + D.SELL_PART * 100 + '%.</p></div>');
  return o.join('');
}

function salvageCard() {
  const T = S.salv, o = ['<div class="card" data-k="salv"><div class="row sb"><h3>Salvage table</h3>' + lvDots(S.lv2.salvage) + '</div>'];
  if (T.table) { const j = G.junkOf(T.table.k); o.push('<p>Taking apart: ' + j.name + ' · ' + secs(T.table.left) + ' left</p><div class="bar"><i style="width:' + (100 * (1 - T.table.left / T.table.total)).toFixed(1) + '%"></i></div>'); }
  else o.push('<p class="dim">' + (T.owned.length ? 'Waiting for room in the materials bin.' : 'Idle. Buy a junk lot below; the table works by itself.') + '</p>');
  if (T.owned.length) o.push('<p class="dim">Waiting: ' + T.owned.map(k => G.junkOf(k).name).join(', ') + ' (' + T.owned.length + '/' + D.SALVAGE.queue + ')</p>');
  o.push('<h3>Scrap yard</h3>');
  if (!T.lots.length) o.push('<p class="dim">Nothing for sale right now. New lots come every ' + D.SALVAGE.refresh + ' days.</p>');
  for (const l of T.lots) {
    const j = G.junkOf(l.k), od = G.lotOdds(S, l.k);
    o.push('<div class="card" data-k="lot' + l.id + '"><div class="row sb"><b>' + j.name + '</b><span>' + money(j.price) + '</span></div><p class="dim">' + od.units[0] + '–' + od.units[1] + ' materials, each one: ' + Object.keys(od.mix).map(m => D.MATS[m].name + ' ' + Math.round(od.mix[m] * 100) + '%').join(' · ') + '</p><p class="dim">' + Math.round(od.part * 100) + '% a working cheap part (' + [...od.from].map(p => P[p].name).join('/') + ') · ' + Math.round(od.alloy * 100) + '% one alloy · ' + secs(od.time) + ' on the table</p><div class="row"><button data-a="lot" data-x="' + l.id + '"' + (S.cash < j.price || T.owned.length >= D.SALVAGE.queue ? ' disabled' : '') + '>Buy</button></div></div>');
  }
  o.push('<p class="dim">About the same as buying materials in a normal season; better when material prices are high. New lots every ' + D.SALVAGE.refresh + ' days.</p></div>');
  return o.join('');
}
function upgradesTab() {
  if (G.inW(S)) return workshopUpgrades();
  const o = [];
  o.push('<h2>Garage upgrades</h2>');
  for (const k in D.UPGRADES) {
    const U = D.UPGRADES[k], lv = S.lv[k], c = G.nextCost(S, k), block = G.upgradeBlock(S, k);
    o.push('<div class="card" data-k="u' + k + '"><div class="row sb"><h3>' + U.name + '</h3>' + lvDots(lv) + '</div><p class="dim">' + (lv ? 'Now: ' + U.what[lv - 1] : 'Not built yet') + '</p>' + (c != null ? '<div class="row sb"><span>Next: ' + U.what[lv] + '</span><button class="go" data-a="up" data-x="' + k + '"' + (block || S.cash < c ? ' disabled' : '') + '>' + money(c) + '</button></div>' + (block ? '<p class="hot">' + block + '</p>' : '') : '<p class="good">Maxed</p>') + '</div>');
  }
  const L = G.maxList(S);
  o.push('<div class="card"><h3>To leave the Garage</h3>' + L.map(x => '<p class="' + (x.ok ? 'good' : 'dim') + '">' + (x.ok ? '✓ ' : '○ ') + esc(x.txt) + (x.have != null && !x.ok ? ' (now ' + x.have + ')' : '') + '</p>').join('') + '<p class="dim">Then pay ' + money(D.GARAGE.move) + ' to move up to the Workshop.</p><button class="go" data-a="move"' + (G.maxed(S) && !S.moved && S.cash >= D.GARAGE.move ? '' : ' disabled') + '>' + (S.moved ? 'Workshop bought' : 'Move to the Workshop') + '</button></div>');
  o.push('<div class="card"><h3>Recent</h3>' + (S.log.slice(0, 8).map(l => '<p class="dim">Day ' + (l.d % D.YEAR + 1) + ': ' + esc(l.txt) + '</p>').join('') || '<p class="dim">Nothing yet.</p>') + '</div>');
  o.push('<div class="card"><h3>Game</h3><p class="dim">' + VERSION + '. Saved on this device. Time only moves while the game is open.</p>' + (ask === 'new' ? '<p class="bad">Start over? Your garage is wiped.</p><div class="row"><button class="go" data-a="newyes">Yes, start over</button><button class="ghost" data-a="newno">Keep playing</button></div>' : '<div class="row"><button class="ghost" data-a="new">Start a new game</button></div>') + '</div>');
  return o.join('');
}

function upCard(k, U, lv) {
  const c = G.nextCost(S, k), block = G.upgradeBlock(S, k);
  return '<div class="card" data-k="u' + k + '"><div class="row sb"><h3>' + U.name + '</h3>' + lvDots(lv) + '</div><p class="dim">' + (lv ? 'Now: ' + U.what[lv - 1] : 'Not built yet') + '</p>' + (c != null ? '<div class="row sb"><span>Next: ' + U.what[lv] + '</span><button class="go" data-a="up" data-x="' + k + '"' + (block || S.cash < c ? ' disabled' : '') + '>' + money(c) + '</button></div>' + (block ? '<p class="hot">' + block + '</p>' : '') : '<p class="good">Maxed</p>') + '</div>';
}
function workshopUpgrades() {
  const o = [], WS = D.WORKSHOP;
  if (S.moved2) o.push('<div class="card"><h3>You bought the Small Factory</h3><p class="dim">That’s the end of this early version. The Small Factory comes in the next build.</p></div>');
  o.push('<h2>Workshop upgrades</h2>');
  for (const k in WS.up) o.push(upCard(k, WS.up[k], S.lv2[k]));
  const L = G.maxList(S);
  o.push('<div class="card"><h3>To leave the Workshop</h3>' + L.map(x => '<p class="' + (x.ok ? 'good' : 'dim') + '">' + (x.ok ? '✓ ' : '○ ') + esc(x.txt) + (x.have != null && !x.ok ? ' (now ' + x.have + ')' : '') + '</p>').join('') + '<p class="dim">Then pay ' + money(WS.goal.move) + ' to move up to the Small Factory. Everything comes with you.</p><button class="go" data-a="move"' + (G.maxed(S) && !S.moved2 && S.cash >= WS.goal.move ? '' : ' disabled') + '>' + (S.moved2 ? 'Small Factory bought' : 'Move to the Small Factory') + '</button></div>');
  o.push('<div class="card"><h3>From the Garage</h3><p class="dim">All six Garage upgrades came with you: hands 25% faster, build quality 1.2, standard parts, part-making for every part, helpers 25% faster.</p></div>');
  o.push('<div class="card"><h3>Recent</h3>' + (S.log.slice(0, 8).map(l => '<p class="dim">Day ' + (l.d % D.YEAR + 1) + ': ' + esc(l.txt) + '</p>').join('') || '<p class="dim">Nothing yet.</p>') + '</div>');
  o.push('<div class="card"><h3>Game</h3><p class="dim">' + VERSION + '. Saved on this device. Time only moves while the game is open.</p>' + (ask === 'new' ? '<p class="bad">Start over? Everything is wiped, back to the garage.</p><div class="row"><button class="go" data-a="newyes">Yes, start over</button><button class="ghost" data-a="newno">Keep playing</button></div>' : '<div class="row"><button class="ghost" data-a="new">Start a new game</button></div>') + '</div>');
  return o.join('');
}
function numbersSheet() {
  const N = G.numbers(S), a = N.yesterday, t = N.today;
  const row = (n, x, y) => '<tr><td>' + n + '</td><td class="n">' + x + '</td><td class="n">' + y + '</td></tr>';
  return '<div class="row sb"><h2>Numbers</h2><button class="ghost" data-a="close">Close</button></div>' +
    (W.length ? '<div class="warnlist">' + W.map(w => '<div>' + esc(w.txt) + '</div>').join('') + '</div>' : '<p class="good">Nothing needs you right now.</p>') +
    '<h3>Build steps</h3><table><thead><tr><th>Step</th><th class="n">Time</th><th>Who</th><th class="n">Waiting</th></tr></thead><tbody>' +
    N.steps.map(s => '<tr><td' + (s.name === N.slow ? ' class="hot"' : '') + '>' + s.name + (s.name === N.slow ? ' (slowest by hand)' : '') + '</td><td class="n">' + s.secs + ' s</td><td>' + s.who + '</td><td class="n' + (s.waiting ? ' hot' : '') + '">' + s.waiting + '</td></tr>').join('') + '</tbody></table>' +
    '<h3>Day by day</h3><table><thead><tr><th></th><th class="n">Yesterday</th><th class="n">Today so far</th></tr></thead><tbody>' +
    row('Money in', money(a.earn), money(t.earn)) + row('Money out', money(a.spend), money(t.spend)) + row('Robots built', a.built, t.built) + row('Sold on market', a.sold, t.sold) + row('Delivered to orders', a.delivered, t.delivered) + row('Parts made', a.made, t.made) + row('Parts bought', a.bought, t.bought) + row('Parts used', a.used, t.used) +
    '</tbody></table><h3>On hand</h3><table><tbody>' + D.ORDER.split('').map(p => row(P[p].name, S.parts[p + '0'] + ' cheap', S.lv.tools >= 2 ? S.parts[p + '1'] + ' standard' : '')).join('') + '</tbody></table>';
}

// ---------- draw everything
function draw() {
  $('cash').textContent = money(S.cash);
  $('rep').textContent = 'Reputation ' + S.rep;
  $('shop').setAttribute('aria-label', G.inW(S) ? 'Your workshop' : 'Your garage');
  $('day').textContent = 'Day ' + G.yearDay(S) + ' / ' + D.YEAR + ' · ' + D.SEASONS[G.seasonOf(S)];
  morphSvg($('shop'), picture());
  morph($('nav'), nav());
  morph($('panel'), { build: buildTab, orders: ordersTab, market: marketTab, supplies: suppliesTab, upgrades: upgradesTab }[tab]());
  if (over) morph($('sheet'), numbersSheet());
}

// ---------- touch
const A = {
  tab: x => { tab = x; $('panel').scrollTop = 0; },
  go: x => { tab = x; $('panel').scrollTop = 0; },
  warn: x => { const w = W[+x]; if (w) toast(w.txt); },
  step: x => act(G.startStep(S, +x)),
  cancel: x => act(G.cancelRobot(S, +x)),
  cancelMake: () => act(G.cancelMaking(S)),
  wstep: x => act(G.startStep(S, S.bench.findIndex(r => r && r.id === +x))),
  wcancel: x => act(G.cancelRobot(S, S.bench.findIndex(r => r && r.id === +x))),
  wseen: () => { S.wSeen = true; save(); },
  lot: x => act(G.buyLot(S, +x), 'Bought. It goes on the salvage table.'),
  alloy: () => act(G.sellAlloy(S)),
  pickbp: (x, y) => { sel[x] = { bp: y, g: {}, order: null }; },
  grade: (x, y) => { const c = sel[x]; c.g[y] = c.g[y] ? 0 : 1; },
  start: x => { const c = sel[x]; const err = G.buyMissingAndStart(S, x === 'w' ? 0 : +x, c.bp, c.g, c.order); if (!err) { if (c.order != null) c.g = {}; c.manual = false; c.order = null; } act(err); },
  keeph: x => act(G.keepHelper(S, +x, sel['h' + x] || 'B')),
  scrap: x => act(G.scrapDone(S, +x), 'Taken apart. Parts are on your shelf.'),
  sellh: x => act(G.sellHelper(S, +x)),
  take: x => act(G.takeOrder(S, +x), 'Order taken. Start it in Build.'),
  drop: x => act(G.dropOrder(S, +x)),
  deliver: (x, y) => act(G.deliverDone(S, +x, +y)),
  mk: (x, y) => { mk[x] = +y; },
  list: x => { const r = S.done.find(d => d.id === +x); if (!r) return; const over = S.sold[r.bp] + S.listed.filter(l => l.bp === r.bp).length >= G.capNow(S, r.bp); act(G.list(S, +x, r.value * (1 + (mk[x] ?? (over ? 0 : 0.2))))); delete mk[x]; },
  price: (x, y) => { const l = S.listed.find(l => l.id === +x); if (l) act(G.setPrice(S, l.id, l.price * (1 + +y))); },
  unlist: x => act(G.unlist(S, +x)),
  bm: (x, y) => act(G.buyMat(S, x, +y)),
  sm: x => act(G.sellMat(S, x, 1)),
  bp: (x, y) => act(G.buyPart(S, x, +y, 1)),
  sp: (x, y) => act(G.sellPart(S, x, +y)),
  make: (x, y) => act(G.makePart(S, x, +y)),
  up: x => act(G.buyUpgrade(S, x)),
  move: () => act(G.moveUp(S)),
  new: () => { ask = 'new'; }, newno: () => { ask = null; },
  newyes: () => { ask = null; S = G.newGame(); sel = {}; mk = {}; save(); toast('New garage. Good luck.', 'good'); },
  close: () => { over = null; $('over').classList.remove('on'); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  const f = A[el.getAttribute('data-a')]; if (!f) return;
  f(el.getAttribute('data-x'), el.getAttribute('data-y')); draw();
});
document.addEventListener('change', e => {
  const el = e.target, c = el.getAttribute('data-c'), x = el.getAttribute('data-x'); if (!c) return;
  if (c === 'pickorder') { sel[x].order = el.value === '' ? null : +el.value; sel[x].manual = true; sel[x].g = {}; }
  if (c === 'retrain') act(G.retrain(S, +x, el.value), 'Retraining: one day.');
  if (c === 'hstep') sel['h' + x] = el.value;
  if (c === 'extra') act(G.setExtra(S, +x, el.value));
  if (c === 'hpart') act(G.setHelperPart(S, +x, el.value[0], +el.value[1]));
  draw();
});
$('numsb').addEventListener('click', () => { over = 'nums'; $('over').classList.add('on'); draw(); });
$('over').addEventListener('click', e => { if (e.target === $('over')) A.close(); });

// ---------- time: one game second per real second, only while the game is open
let last = performance.now(), carry = 0;
function loop() {
  const now = performance.now();
  if (document.hidden) { last = now; return; }
  carry += Math.min(5, (now - last) / 1000); last = now;
  const n = Math.floor(carry); carry -= n;
  if (n) { G.tick(S, n); for (const e of S._ev || []) toast(e.txt, e.kind); S._ev = []; }
  draw();
  if (Date.now() - savedAt > 5000) save();
}
setInterval(loop, 250);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else last = performance.now(); });
addEventListener('pagehide', save);
draw();
window._S = () => S; window._A = A; // for testing in the browser
}
