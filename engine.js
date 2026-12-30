// Robot Factory engine: all game rules, no drawing. Runs in the browser and in Node (dev/test.js).
// S is the whole saved game. Keys starting with _ are rebuilt on load and never saved.
(function (root) {
const D = typeof require != 'undefined' ? require('./data.js') : root.D;
const { DAY, SEASON, YEAR, PARTS, GRADES, BOTS, MATS, UPGRADES } = D;
const SAVE_V = 1;
const keys = o => Object.keys(o);
// guards: every action checks its inputs, so a bad tap can never break the save
const isMat = m => Object.prototype.hasOwnProperty.call(MATS, m), isPart = p => Object.prototype.hasOwnProperty.call(PARTS, p);
const isGrade = g => Number.isInteger(g) && g >= 0 && g < GRADES.length, isBot = b => Object.prototype.hasOwnProperty.call(BOTS, b);
const isStep = s => s === 'X' || isPart(s);
const count = n => { n = Math.floor(+n); return Number.isFinite(n) && n >= 1 ? n : 0; };
const okPrice = p => typeof p === 'number' && Number.isFinite(p) && p >= 1;

function rng(S) { let a = (S.rng = (S.rng + 0x6D2B79F5) | 0); a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61); return ((a ^ (a >>> 14)) >>> 0) / 4294967296; }

function newGame(seed = Date.now() % 1e9) {
  const S = {
    v: SAVE_V, t: 0, rng: seed | 0, cash: 200, rep: 0, id: 1,
    lv: {}, mats: {}, heat: {}, parts: {},
    bench: [null], making: null, helpers: [], done: [], listed: [],
    sold: {}, season: 0, orders: [], taken: [], nextOrder: 0,
    st: blankStat(), st0: blankStat(), moved: false, everHelper: 0, log: [],
  };
  for (const k in UPGRADES) S.lv[k] = UPGRADES[k].start;
  for (const k in MATS) { S.mats[k] = 0; S.heat[k] = 0; }
  for (const p in PARTS) for (let g = 0; g < GRADES.length; g++) S.parts[p + g] = 0;
  for (const b in BOTS) S.sold[b] = 0;
  postOrder(S); postOrder(S);
  S.nextOrder = D.BOARD.every;
  return S;
}
function blankStat() { return { earn: 0, spend: 0, built: 0, made: 0, bought: 0, used: 0, sold: 0, delivered: 0 }; }

// ---------- small helpers
const day = S => Math.floor(S.t / DAY);
const yearDay = S => day(S) % YEAR + 1;
const seasonOf = S => Math.floor((day(S) % YEAR) / SEASON);
const ev = (S, txt, kind = '') => { (S._ev || (S._ev = [])).push({ txt, kind }); S.log.unshift({ d: day(S), txt }); if (S.log.length > 30) S.log.length = 30; };
const slots = S => S.lv.bench >= 3 ? 2 : 1;
const handSpeed = S => S.lv.bench >= 2 ? 1.25 : 1;
const shelfCap = S => D.SHELF[S.lv.shelf - 1];
const marketCap = S => D.MARKET[S.lv.market - 1];
const bays = S => S.lv.helper >= 3 ? 2 : S.lv.helper >= 1 ? 1 : 0;
const quality = S => D.QUALITY[S.lv.tools - 1];
const partCount = S => keys(S.parts).reduce((a, k) => a + S.parts[k], 0) + (S.making ? 1 : 0);
const matCount = S => keys(S.mats).reduce((a, k) => a + S.mats[k], 0);
const gradeOK = (S, g) => S.lv.tools >= GRADES[g].tools;
const canMakePart = (S, p) => S.lv.make >= PARTS[p].make;
const unlocked = (S, b) => BOTS[b].helper ? S.lv.helper >= 1 : S.rep >= BOTS[b].rep;
const capNow = (S, b) => Math.round(BOTS[b].cap * BOTS[b].season[seasonOf(S)]);
const youBusy = S => !!S.making || S.bench.some(r => r && r.by === 'you');

// value of a robot from its type, part grades and build quality
function value(bp, grades, q = 1) {
  const B = BOTS[bp];
  return Math.round((B.base + [...B.slots].reduce((a, s) => a + PARTS[s].buy * GRADES[grades[s] || 0].val, 0)) * q);
}
const partPrice = (p, g) => PARTS[p].buy * GRADES[g].cost;
function matPrice(S, m) { return Math.round(MATS[m].price * MATS[m].season[seasonOf(S)] * (1 + 0.02 * S.heat[m]) * 100) / 100; }
function stepTime(S, s, g, by) {
  const base = s === 'X' ? D.TEST : PARTS[s].t * GRADES[g].time;
  if (by === 'you') return base / handSpeed(S);
  return base / by.sp / (S.lv.helper >= 2 ? 1.25 : 1);
}

// ---------- materials and parts
function buyMat(S, m, n = 1) {
  if (!isMat(m) || !count(n)) return 'Nothing to buy.';
  n = Math.min(count(n), D.MAT_BIN - matCount(S));
  if (n <= 0) return 'The bin is full (holds ' + D.MAT_BIN + ').';
  let cost = 0; for (let i = 0; i < n; i++) { cost += matPrice(S, m); S.heat[m]++; }
  cost = Math.round(cost * 100) / 100;
  if (S.cash < cost) { for (let i = 0; i < n; i++) S.heat[m]--; return 'Not enough money.'; }
  S.cash -= cost; S.mats[m] += n; S.st.spend += cost; return '';
}
function sellMat(S, m, n = 1) {
  if (!isMat(m)) return 'None to sell.';
  n = Math.min(count(n), S.mats[m]); if (n <= 0) return 'None to sell.';
  const got = Math.round(MATS[m].price * MATS[m].season[seasonOf(S)] * D.SELL_MAT * n * 100) / 100;
  S.mats[m] -= n; S.cash += got; S.st.earn += got; return '';
}
function buyPart(S, p, g = 0, n = 1) {
  if (!isPart(p) || !isGrade(g) || !count(n)) return 'Nothing to buy.';
  n = count(n);
  if (!gradeOK(S, g)) return GRADES[g].name + ' parts need Tools level ' + GRADES[g].tools + '.';
  if (partCount(S) + n > shelfCap(S)) return 'The parts shelf is full (holds ' + shelfCap(S) + ').';
  const cost = partPrice(p, g) * n;
  if (S.cash < cost) return 'Not enough money.';
  S.cash -= cost; S.parts[p + g] += n; S.st.spend += cost; S.st.bought += n; return '';
}
function sellPart(S, p, g = 0) {
  if (!isPart(p) || !isGrade(g)) return 'None to sell.';
  if (S.parts[p + g] <= 0) return 'None to sell.';
  S.parts[p + g]--; const got = Math.round(partPrice(p, g) * D.SELL_PART); S.cash += got; S.st.earn += got; return '';
}
function matsFor(p, g) { const o = {}; for (const m in PARTS[p].mat) o[m] = PARTS[p].mat[m] * GRADES[g].cost; return o; }
function makePart(S, p, g = 0) {
  if (!isPart(p) || !isGrade(g)) return 'Can’t make that.';
  if (!canMakePart(S, p)) return 'Part-making can’t make ' + PARTS[p].name + 's yet.';
  if (!gradeOK(S, g)) return GRADES[g].name + ' parts need Tools level ' + GRADES[g].tools + '.';
  if (youBusy(S)) return 'Your hands are busy. Wait for the step you’re doing to finish.';
  if (partCount(S) + 1 > shelfCap(S)) return 'The parts shelf is full.';
  const need = matsFor(p, g);
  for (const m in need) if (S.mats[m] < need[m]) return 'Need ' + need[m] + ' ' + MATS[m].name.toLowerCase() + ' (you have ' + S.mats[m] + ').';
  for (const m in need) S.mats[m] -= need[m];
  S.making = { p, g, left: PARTS[p].t * GRADES[g].time * D.MAKE_TIME, total: PARTS[p].t * GRADES[g].time * D.MAKE_TIME };
  return '';
}
function cancelMaking(S) {
  if (!S.making) return 'Nothing being made.';
  const need = matsFor(S.making.p, S.making.g); for (const m in need) S.mats[m] += need[m]; // materials come back, even past the bin size
  S.making = null; return '';
}

// ---------- building robots
function missing(S, bp, grades) {
  const need = {}; for (const s of BOTS[bp].slots) { const k = s + (grades[s] || 0); need[k] = (need[k] || 0) + 1; }
  const out = []; for (const k in need) if (S.parts[k] < need[k]) out.push({ k, p: k[0], g: +k[1], n: need[k] - S.parts[k] });
  return out;
}
const missingCost = (S, bp, grades) => missing(S, bp, grades).reduce((a, x) => a + partPrice(x.p, x.g) * x.n, 0);
function cleanGrades(bp, grades) { const g = {}; for (const s of BOTS[bp].slots) g[s] = isGrade(grades && grades[s]) ? grades[s] : 0; return g; }
function startRobot(S, slot, bp, grades = {}, orderId = null) {
  if (!Number.isInteger(slot) || slot < 0 || !isBot(bp)) return 'That bench spot is busy.';
  grades = cleanGrades(bp, grades);
  if (slot >= slots(S) || S.bench[slot]) return 'That bench spot is busy.';
  if (!unlocked(S, bp)) return BOTS[bp].helper ? 'Buy the Helper bay first.' : 'Needs reputation ' + BOTS[bp].rep + '.';
  const o = orderId != null ? S.taken.find(x => x.id === orderId) : null;
  if (orderId != null && !o) return 'That order is gone.';
  const g = {}; for (const s of BOTS[bp].slots) { g[s] = grades[s] || 0; if (!gradeOK(S, g[s])) return 'Standard parts need Tools level 2.'; }
  if (o && o.grade) for (const s in g) if (g[s] < o.grade) return 'This order needs ' + GRADES[o.grade].name.toLowerCase() + ' parts or better.';
  const supplied = !!(o && o.supplied);
  if (!supplied) { const miss = missing(S, bp, g); if (miss.length) return 'Missing parts: ' + miss.map(x => x.n + ' ' + GRADES[x.g].name.toLowerCase() + ' ' + PARTS[x.p].name).join(', ') + '.'; for (const s in g) S.parts[s + g[s]]--; S.st.used += BOTS[bp].slots.length; }
  S.bench[slot] = { id: S.id++, bp, g, steps: [...BOTS[bp].slots, 'X'], cur: 0, left: 0, total: 0, by: null, order: o ? o.id : null, supplied };
  return '';
}
function buyMissingAndStart(S, slot, bp, grades = {}, orderId = null) {
  if (!Number.isInteger(slot) || slot < 0 || !isBot(bp)) return 'That bench spot is busy.';
  grades = cleanGrades(bp, grades);
  const o = orderId != null ? S.taken.find(x => x.id === orderId) : null;
  if (!(o && o.supplied)) {
    const miss = missing(S, bp, grades), cost = miss.reduce((a, x) => a + partPrice(x.p, x.g) * x.n, 0), n = miss.reduce((a, x) => a + x.n, 0);
    if (S.cash < cost) return 'Not enough money for the missing parts ($' + cost + ').';
    // parts go straight onto the robot, so they never need shelf room
    if (slot >= slots(S) || S.bench[slot]) return 'That bench spot is busy.';
    for (const x of miss) { S.parts[x.k] += x.n; S.cash -= partPrice(x.p, x.g) * x.n; S.st.spend += partPrice(x.p, x.g) * x.n; S.st.bought += x.n; }
    const err = startRobot(S, slot, bp, grades, orderId);
    if (err) { for (const x of miss) { S.parts[x.k] -= x.n; S.cash += partPrice(x.p, x.g) * x.n; S.st.spend -= partPrice(x.p, x.g) * x.n; S.st.bought -= x.n; } }
    return err;
  }
  return startRobot(S, slot, bp, grades, orderId);
}
function cancelRobot(S, slot) {
  const r = S.bench[slot]; if (!r) return 'Nothing there.';
  if (!r.supplied) for (const s of BOTS[r.bp].slots) S.parts[s + r.g[s]]++; // parts come back, even past the shelf size
  S.bench[slot] = null; return '';
}
function startStep(S, slot) {
  const r = S.bench[slot]; if (!r) return 'Nothing on that bench.';
  if (r.by) return 'That step is already running.';
  if (youBusy(S)) return 'Your hands are busy with another step.';
  const s = r.steps[r.cur];
  r.by = 'you'; r.total = r.left = stepTime(S, s, r.g[s] || 0, 'you');
  return '';
}
function finishRobot(S, slot) {
  const r = S.bench[slot]; S.bench[slot] = null;
  const val = value(r.bp, r.g, BOTS[r.bp].helper ? 1 : quality(S));
  S.st.built++;
  const o = r.order != null ? S.taken.find(x => x.id === r.order) : null;
  if (o) return deliver(S, o, { bp: r.bp, g: r.g, value: val });
  S.done.push({ id: r.id, bp: r.bp, g: r.g, value: val });
  ev(S, BOTS[r.bp].name + ' finished' + (BOTS[r.bp].helper ? '. Put it to work in Build.' : '. List it in Market.'), 'good');
}

// ---------- helpers
const helperSpeed = g => { const v = Object.values(g); return 1 + 0.5 * v.filter(x => x >= 1).length / v.length; };
function keepHelper(S, doneId, step) {
  const i = S.done.findIndex(x => x.id === doneId); if (i < 0) return 'That robot is gone.';
  const r = S.done[i]; if (!BOTS[r.bp].helper) return 'Only helper robots can work your steps.';
  if (!isStep(step)) return 'Pick a step for it.';
  if (S.helpers.length >= bays(S)) return 'No free helper room. Buy the next Helper bay level, or sell a helper.';
  S.done.splice(i, 1);
  S.helpers.push({ id: r.id, sp: helperSpeed(r.g), step, retrain: 0, g: r.g, value: r.value, busy: null });
  S.everHelper = Math.max(S.everHelper, S.helpers.length);
  ev(S, 'Helper now works the ' + stepName(step) + ' step.', 'good'); return '';
}
function retrain(S, hid, step) {
  const h = S.helpers.find(x => x.id === hid); if (!h) return 'No such helper.';
  if (!isStep(step)) return 'Pick a step for it.';
  if (h.step === step) return 'It already works that step.';
  freeHelper(S, h); h.step = step; h.retrain = D.RETRAIN; return '';
}
function freeHelper(S, h) { for (const r of S.bench) if (r && r.by === h.id) { r.by = null; r.left = 0; } h.busy = null; }
function sellHelper(S, hid) {
  const i = S.helpers.findIndex(x => x.id === hid); if (i < 0) return 'No such helper.';
  const h = S.helpers[i]; freeHelper(S, h); S.helpers.splice(i, 1);
  const got = Math.round(h.value * 0.7); S.cash += got; S.st.earn += got; return '';
}
// a finished helper robot back on the shelf (not yet working) can be taken apart: its parts come back
function scrapDone(S, doneId) {
  const i = S.done.findIndex(x => x.id === doneId); if (i < 0) return 'That robot is gone.';
  const r = S.done[i]; S.done.splice(i, 1);
  for (const s of BOTS[r.bp].slots) S.parts[s + r.g[s]]++; return '';
}
const stepName = s => s === 'X' ? 'Test' : PARTS[s].name;

// ---------- market
function sellTime(S, bp, value, price, extra = 0) {
  const m = price / value - 1;
  const over = S.sold[bp] + S.listed.filter(l => l.bp === bp).length + extra >= capNow(S, bp);
  if (m < 0 && !over) return 0; // under value sells right away, while this season still has buyers for it
  return D.sellDays(Math.max(0, m)) * (over ? D.OVER_CAP : 1) * (1 - D.REP_SPEED(S.rep));
}
function list(S, doneId, price) {
  const i = S.done.findIndex(x => x.id === doneId); if (i < 0) return 'That robot is gone.';
  if (!okPrice(price)) return 'Set a price of $1 or more.';
  const r = S.done[i]; price = Math.round(price);
  if (BOTS[r.bp].helper) return 'Helpers are sold from Build, not the market.';
  const days = sellTime(S, r.bp, r.value, price, 0);
  if (days === 0) { S.done.splice(i, 1); sold(S, r.bp, price, true); return ''; }
  if (S.listed.length >= marketCap(S)) return 'Your market shelves are full (' + marketCap(S) + ').';
  S.done.splice(i, 1);
  S.listed.push({ id: r.id, bp: r.bp, g: r.g, value: r.value, price, total: days, left: days });
  return '';
}
function setPrice(S, lid, price) {
  const l = S.listed.find(x => x.id === lid); if (!l) return 'Not listed.';
  if (!okPrice(price)) return 'Set a price of $1 or more.';
  price = Math.round(price);
  const gone = isFinite(l.total) ? l.total - l.left : 0;
  S.listed = S.listed.filter(x => x !== l);
  const days = sellTime(S, l.bp, l.value, price, 0);
  if (days === 0) { sold(S, l.bp, price, true); return ''; }
  l.price = price; l.total = days; l.left = Math.max(0.05, days - gone); S.listed.push(l); return '';
}
function unlist(S, lid) {
  const i = S.listed.findIndex(x => x.id === lid); if (i < 0) return 'Not listed.';
  const l = S.listed[i]; S.listed.splice(i, 1); S.done.push({ id: l.id, bp: l.bp, g: l.g, value: l.value }); return '';
}
function sold(S, bp, price, quick) { S.cash += price; S.st.earn += price; S.st.sold++; S.sold[bp]++; ev(S, BOTS[bp].name + ' sold for $' + price + (quick ? ' right away' : '') + '.', 'good'); }

// ---------- orders
function postOrder(S, rescue = false) {
  const id = S.id++;
  if (rescue) { S.orders.unshift({ id, bp: 'clean', qty: D.RESCUE.qty, grade: 0, price: D.RESCUE.fee, due: D.RESCUE.due, age: 0, supplied: true }); return; }
  const open = D.SELLABLE.filter(b => S.rep >= BOTS[b].rep);
  const bp = rng(S) < 0.45 ? 'clean' : open[Math.floor(rng(S) * open.length)];
  const big = S.rep >= 30 && rng(S) < 0.25;
  const qty = big ? 3 + Math.floor(rng(S) * 2) : 1 + Math.floor(rng(S) * 3);
  const grade = S.lv.tools >= 2 && rng(S) < 0.3 ? 1 : 0;
  const g = {}; for (const s of BOTS[bp].slots) g[s] = grade;
  const price = Math.round(value(bp, g, 1) * (0.9 + rng(S) * 0.1) * (big ? 1.1 : 1));
  S.orders.push({ id, bp, qty, grade, price, due: D.BOARD.dueBase + qty * D.BOARD.dueEach, age: 0, supplied: false, big });
}
function handSecs(S, bp, g = 0, from = 0) {
  const helperSteps = S.helpers.filter(h => !h.retrain).map(h => h.step);
  return [...BOTS[bp].slots, 'X'].slice(from).reduce((a, s) => a + (helperSteps.includes(s) ? 0 : stepTime(S, s, s === 'X' ? 0 : g, 'you')), 0);
}
// how much hand time your taken orders still need, in seconds
function queuedSecs(S) {
  let n = 0;
  for (const o of S.taken) {
    const onBench = S.bench.filter(r => r && r.order === o.id);
    for (const r of onBench) n += handSecs(S, r.bp, o.grade, r.cur) - (r.by === 'you' ? r.total - r.left : 0);
    const notStarted = o.left - onBench.length - S.done.filter(d => d.bp === o.bp).length * 0;
    n += Math.max(0, notStarted) * handSecs(S, o.bp, o.grade);
  }
  return n;
}
function orderParts(S, o) { if (o.supplied) return 0; const g = {}; for (const s of BOTS[o.bp].slots) g[s] = o.grade; return [...BOTS[o.bp].slots].reduce((a, s) => a + partPrice(s, o.grade), 0) * o.qty; }
function rating(S, o) {
  const need = queuedSecs(S) + o.qty * handSecs(S, o.bp, o.grade), have = o.due * DAY, r = need / have;
  const committed = S.taken.reduce((a, x) => a + orderParts(S, x) * x.left / x.qty, 0);
  if (!o.supplied && orderParts(S, o) + committed > S.cash + partsValue(S)) return { label: 'Can’t afford parts', cls: 'bad', r };
  if (o.grade && S.lv.tools < 2) return { label: 'Needs Tools 2', cls: 'bad', r };
  if (r >= 1) return { label: 'Can’t make it', cls: 'bad', r };
  if (r >= 0.8) return { label: 'Tight', cls: 'warn', r };
  if (r >= 0.5) return { label: 'OK', cls: 'ok', r };
  return { label: 'Easy', cls: 'good', r };
}
const partsValue = S => keys(S.parts).reduce((a, k) => a + S.parts[k] * partPrice(k[0], +k[1]), 0);
function takeOrder(S, id) {
  const i = S.orders.findIndex(x => x.id === id); if (i < 0) return 'That order is gone.';
  const o = S.orders[i]; S.orders.splice(i, 1);
  S.taken.push({ ...o, left: o.qty, dueAt: S.t + o.due * DAY });
  return '';
}
function dropOrder(S, id) {
  const i = S.taken.findIndex(x => x.id === id); if (i < 0) return 'Not taken.';
  const o = S.taken[i]; S.taken.splice(i, 1); unhook(S, o);
  S.rep = Math.max(0, S.rep - D.BOARD.repMiss); ev(S, 'Order dropped. Reputation −' + D.BOARD.repMiss + '.', 'bad'); return '';
}
// robots being built for an order that ended become your own. Supplied robots go back to the customer.
function unhook(S, o) { S.bench.forEach((r, i) => { if (r && r.order === o.id) { if (r.supplied) S.bench[i] = null; else r.order = null; } }); }
function deliver(S, o, r) {
  S.cash += o.price; S.st.earn += o.price; S.st.delivered++; o.left--;
  const onTime = S.t <= o.dueAt; if (onTime) S.rep += D.BOARD.repOn;
  if (o.left <= 0) { S.taken = S.taken.filter(x => x !== o); ev(S, 'Order filled: ' + o.qty + ' ' + BOTS[o.bp].name + (o.qty > 1 ? 's' : '') + '. +' + D.BOARD.repOn * o.qty + ' reputation.', 'good'); }
  return '';
}
function deliverDone(S, oid, doneId) {
  const o = S.taken.find(x => x.id === oid); if (!o) return 'That order is gone.';
  const i = S.done.findIndex(x => x.id === doneId); if (i < 0) return 'That robot is gone.';
  const r = S.done[i]; if (r.bp !== o.bp) return 'Wrong robot type.';
  if (o.grade && Object.values(r.g).some(g => g < o.grade)) return 'This order needs standard parts.';
  if (o.supplied) return 'This customer is bringing their own parts. Build theirs from Build.';
  S.done.splice(i, 1); return deliver(S, o, r);
}

// ---------- upgrades
function nextCost(S, k) { if (!Object.prototype.hasOwnProperty.call(UPGRADES, k)) return null; const U = UPGRADES[k], lv = S.lv[k], idx = U.start === 0 ? lv : lv; return idx < U.cost.length ? U.cost[idx] : null; }
function upgradeBlock(S, k) {
  if (!Object.prototype.hasOwnProperty.call(UPGRADES, k)) return 'Maxed';
  const U = UPGRADES[k], c = nextCost(S, k);
  if (c == null) return 'Maxed';
  if (U.rep && S.lv[k] === 0 && S.rep < U.rep) return 'Opens at reputation ' + U.rep;
  if (U.needs && S.lv[U.needs] < 1) return 'Needs ' + UPGRADES[U.needs].name + ' first';
  if (S.cash < c) return '';
  return '';
}
function buyUpgrade(S, k) {
  const c = nextCost(S, k); if (c == null) return 'Already maxed.';
  const b = upgradeBlock(S, k); if (b) return b + '.';
  if (S.cash < c) return 'Not enough money ($' + c + ').';
  S.cash -= c; S.st.spend += c; S.lv[k]++;
  if (k === 'bench' && S.lv.bench >= 3 && S.bench.length < 2) S.bench.push(null);
  ev(S, UPGRADES[k].name + ' level ' + S.lv[k] + ': ' + UPGRADES[k].what[S.lv[k] - (UPGRADES[k].start === 0 ? 1 : 1)] + '.', 'good');
  return '';
}
function maxList(S) {
  const out = keys(UPGRADES).map(k => ({ txt: UPGRADES[k].name + ' level 3', ok: S.lv[k] >= 3 }));
  out.push({ txt: 'Reputation ' + D.GARAGE.rep, ok: S.rep >= D.GARAGE.rep, have: S.rep });
  out.push({ txt: D.GARAGE.helpers + ' helpers built and working', ok: S.helpers.length >= D.GARAGE.helpers, have: S.helpers.length });
  return out;
}
const maxed = S => maxList(S).every(x => x.ok);
function moveUp(S) {
  if (!maxed(S)) return 'Max out the Garage first.';
  if (S.cash < D.GARAGE.move) return 'Moving to the Workshop costs $' + D.GARAGE.move + '.';
  S.cash -= D.GARAGE.move; S.moved = true; ev(S, 'You bought the Workshop!', 'good'); return '';
}

// ---------- time
function tick(S, secs = 1) {
  for (let k = 0; k < secs; k++) step1(S);
}
function step1(S) {
  const d0 = day(S); S.t++;
  if (day(S) !== d0) newDay(S);
  // your hands
  if (S.making) { S.making.left--; if (S.making.left <= 0) { S.parts[S.making.p + S.making.g]++; S.st.made++; ev(S, PARTS[S.making.p].name + ' made.', ''); S.making = null; } }
  // helpers pick up waiting work on their step
  for (const h of S.helpers) {
    if (h.retrain > 0) { h.retrain--; if (h.retrain === 0) ev(S, 'Helper retrained for ' + stepName(h.step) + '.', 'good'); continue; }
    if (S.bench.some(r => r && r.by === h.id)) continue;
    const r = S.bench.find(r => r && !r.by && r.steps[r.cur] === h.step);
    if (r) { r.by = h.id; r.total = r.left = stepTime(S, h.step, r.g[h.step] || 0, h); }
  }
  S.bench.forEach((r, i) => {
    if (!r || !r.by) return;
    r.left--; if (r.left > 0) return;
    r.by = null; r.left = 0; r.cur++;
    if (r.cur >= r.steps.length) finishRobot(S, i);
  });
  // market
  for (const l of S.listed) l.left -= 1 / DAY;
  for (const l of S.listed.filter(l => l.left <= 0)) { S.listed = S.listed.filter(x => x !== l); sold(S, l.bp, l.price, false); }
  // deadlines
  for (const o of S.taken.filter(o => S.t > o.dueAt)) {
    S.taken = S.taken.filter(x => x !== o); unhook(S, o);
    S.rep = Math.max(0, S.rep - D.BOARD.repMiss); ev(S, 'Missed the deadline on ' + BOTS[o.bp].name + 's. Reputation −' + D.BOARD.repMiss + '.', 'bad');
  }
}
function newDay(S) {
  S.st0 = S.st; S.st = blankStat();
  const s = seasonOf(S); if (s !== S.season) { S.season = s; for (const b in S.sold) S.sold[b] = 0; ev(S, D.SEASONS[s] + ' begins. Buyers are back for every robot type.', 'sig'); }
  for (const m in S.heat) S.heat[m] = Math.floor(S.heat[m] * 0.8);
  for (const o of S.orders) o.age++;
  S.orders = S.orders.filter(o => o.age < D.BOARD.life || o.supplied && o.age < D.BOARD.life * 2);
  if (day(S) >= S.nextOrder) { if (S.orders.filter(o => !o.supplied).length < D.BOARD.size) postOrder(S); S.nextOrder = day(S) + D.BOARD.every; }
  if (struggling(S) && !S.orders.some(o => o.supplied) && !S.taken.some(o => o.supplied)) { postOrder(S, true); ev(S, 'A customer offers a job with their own parts. See Orders.', 'sig'); }
}
// counts money AND things: cash, parts, materials, finished and listed robots, and robots on the bench
function worth(S) {
  let w = S.cash + partsValue(S) + keys(S.mats).reduce((a, m) => a + S.mats[m] * matPrice(S, m), 0);
  for (const r of S.done) if (!BOTS[r.bp].helper) w += r.value;
  for (const l of S.listed) w += Math.min(l.price, l.value);
  for (const r of S.bench) if (r && !r.supplied) w += [...BOTS[r.bp].slots].reduce((a, s) => a + partPrice(s, r.g[s]), 0);
  if (S.making) w += partPrice(S.making.p, S.making.g);
  return w;
}
// struggling: can't pay for one robot's parts in cash, and everything you own together is still low
const struggling = S => S.cash < D.RESCUE.cash && worth(S) < D.RESCUE.worth;

// ---------- what needs attention (warnings on the picture), the real reason each time
function warnings(S) {
  const w = [];
  S.bench.forEach((r, i) => {
    if (!r) { w.push({ at: 'bench' + i, txt: 'Bench ' + (i + 1) + ' is empty. Start a robot in Build.', lvl: 1 }); return; }
    if (!r.by) {
      const s = r.steps[r.cur], h = S.helpers.find(h => h.step === s);
      if (h && h.retrain) w.push({ at: 'bench' + i, txt: 'Waiting on the ' + stepName(s) + ' helper, still retraining.', lvl: 1 });
      else if (!h) w.push({ at: 'bench' + i, txt: 'Waiting for you to start the ' + stepName(s) + ' step.', lvl: 2 });
    }
  });
  for (const h of S.helpers) if (!h.retrain && !S.bench.some(r => r && r.by === h.id) && !S.bench.some(r => r && r.steps[r.cur] === h.step)) w.push({ at: 'helper' + h.id, txt: 'Your ' + stepName(h.step) + ' helper has no robot at its step.', lvl: 1 });
  if (S.listed.length >= marketCap(S) && S.done.some(d => !BOTS[d.bp].helper)) w.push({ at: 'market', txt: 'Market shelves full. A finished robot is waiting for a slot.', lvl: 2 });
  else if (S.done.some(d => !BOTS[d.bp].helper)) w.push({ at: 'market', txt: 'A finished robot is waiting to be listed.', lvl: 2 });
  if (S.done.some(d => BOTS[d.bp].helper) && S.helpers.length < bays(S)) w.push({ at: 'helperbay', txt: 'A helper is built. Give it a step in Build.', lvl: 2 });
  for (const l of S.listed) if (l.left > 10) w.push({ at: 'market', txt: BOTS[l.bp].name + ' at $' + l.price + ' will sit about ' + Math.round(l.left) + ' days.', lvl: 1 });
  for (const o of S.taken) { const left = (o.dueAt - S.t) / DAY; if (left < 1.5) w.push({ at: 'orders', txt: 'Order due in ' + (left < 1 ? 'under a day' : 'about a day') + ': ' + o.left + ' ' + BOTS[o.bp].name + ' left.', lvl: 2 }); }
  // can't start anything: say why and what gets you out (sell spares, or make the missing part)
  if (!struggling(S) && S.bench.some(r => !r) && !S.done.length && !S.listed.length) {
    const cheapest = Math.min(...D.SELLABLE.filter(b => unlocked(S, b)).map(b => missingCost(S, b, {})));
    if (cheapest > S.cash) w.push({ at: 'top', txt: 'Not enough cash for the parts you’re missing ($' + cheapest + '). Sell spare parts or materials in Supplies' + (S.lv.make ? ', or make the missing parts' : '') + '.', lvl: 2 });
  }
  if (struggling(S)) w.push({ at: 'top', txt: 'Money and stock are both low. Watch Orders for a customer who brings parts.', lvl: 2 });
  return w;
}

// ---------- numbers view: where every step and item stands
function numbers(S) {
  const steps = D.ORDER.split('').concat('X').map(s => {
    const waiting = S.bench.filter(r => r && !r.by && r.steps[r.cur] === s).length;
    const running = S.bench.filter(r => r && r.by && r.steps[r.cur] === s).length;
    const hs = S.helpers.filter(h => h.step === s);
    return { s, name: stepName(s), secs: s === 'X' ? D.TEST : PARTS[s].t, who: hs.length ? hs.map(h => h.retrain ? 'helper (retraining)' : 'helper ×' + (h.sp * (S.lv.helper >= 2 ? 1.25 : 1)).toFixed(2)).join(', ') : 'you', waiting, running };
  });
  const used = new Set(S.bench.filter(Boolean).flatMap(r => r.steps)); // judge the slowest step on what you're actually building
  const slow = steps.filter(x => x.who === 'you' && (!used.size || used.has(x.s))).reduce((a, x) => x.secs > (a ? a.secs : 0) ? x : a, null);
  return { steps, slow: slow && slow.name, today: S.st, yesterday: S.st0 };
}

// ---------- save
function pack(S) { const o = {}; for (const k in S) if (k[0] !== '_') o[k] = S[k]; return JSON.stringify(o); }
function unpack(txt) { const S = JSON.parse(txt); if (!S || S.v !== SAVE_V) throw new Error('old save'); while (S.bench.length < slots(S)) S.bench.push(null);
  for (const l of S.listed) { if (l.left == null) l.left = Infinity; if (l.total == null) l.total = Infinity; } // "never sells" saves as null
  return S; }

const G = { newGame, tick, day, yearDay, seasonOf, slots, handSpeed, shelfCap, marketCap, bays, quality, partCount, matCount, gradeOK, canMakePart, unlocked, capNow, youBusy,
  value, partPrice, matPrice, stepTime, buyMat, sellMat, buyPart, sellPart, makePart, cancelMaking, matsFor, missing, missingCost, startRobot, buyMissingAndStart, cancelRobot, startStep,
  keepHelper, retrain, sellHelper, scrapDone, helperSpeed, stepName, sellTime, list, setPrice, unlist, takeOrder, dropOrder, deliverDone, rating, handSecs, orderParts,
  nextCost, upgradeBlock, buyUpgrade, maxList, maxed, moveUp, struggling, worth, warnings, numbers, pack, unpack };
if (typeof module != 'undefined') module.exports = G; else root.G = G;
})(this);
