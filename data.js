// Robot Factory data: every number the game uses lives here. Rules live in engine.js.
// Numbers marked "draft" in the blueprint; the Garage numbers were tested in dev/garage-sim.js first.
(function (root) {
const DAY = 60;            // game seconds in one day (1 day = 1 minute of play)
const YEAR = 200, SEASON = 50;
const SEASONS = ['Spring', 'Summer', 'Fall', 'Winter'];
const TEST = 10;           // every robot ends with a 10 s test

const MATS = {
  metal:   { name: 'Metal',   price: 4,  season: [1, 1.1, 0.95, 1.05] },
  wire:    { name: 'Wire',    price: 3,  season: [1, 0.95, 1.05, 1.1] },
  plastic: { name: 'Plastic', price: 2,  season: [0.95, 1.05, 1, 1.05] },
  chips:   { name: 'Chips',   price: 10, season: [1.05, 1, 0.9, 1.15] },
};
const MAT_BIN = 40;        // the Garage bin holds 40 materials (the Storeroom is a Workshop upgrade)

// five part slots. buy = price for a cheap one; t = install seconds by hand; mat = materials to make one
const PARTS = {
  F: { name: 'Frame', buy: 20, t: 10, mat: { metal: 3, plastic: 1 }, make: 1 },
  M: { name: 'Motor', buy: 20, t: 15, mat: { metal: 2, wire: 2 }, make: 2 },
  P: { name: 'Power', buy: 18, t: 15, mat: { metal: 1, wire: 2, plastic: 1 }, make: 2 },
  B: { name: 'Brain', buy: 32, t: 30, mat: { chips: 2, wire: 1 }, make: 3 },
  T: { name: 'Tool',  buy: 18, t: 20, mat: { metal: 2, wire: 1, plastic: 1 }, make: 1 },
};
const ORDER = 'FMPBT';
// grades: cost = price and materials multiplier, val = worth in a robot, time = install time multiplier
const GRADES = [
  { name: 'Cheap',    cost: 1, val: 1,    time: 1,   tools: 1 },
  { name: 'Standard', cost: 2, val: 2.15, time: 1.3, tools: 2 },
];
const MAKE_TIME = 1.5;     // making a part by hand takes 1.5x its install time
const SELL_PART = 0.6, SELL_MAT = 0.75; // selling spares back (parts sell for less than their materials cost, so make-and-sell never prints money)

const BOTS = {
  clean: { name: 'Cleaning bot', slots: 'FMP',   base: 30, rep: 0,   cap: 30, season: [1.2, 1, 0.9, 0.9] },
  deliv: { name: 'Delivery bot', slots: 'FMPB',  base: 45, rep: 40,  cap: 20, season: [0.9, 1, 1, 1.3] },
  secur: { name: 'Security bot', slots: 'FMPBT', base: 70, rep: 120, cap: 12, season: [1, 0.9, 1.2, 1] },
  helper:{ name: 'Helper',       slots: 'FMPT',  base: 25, rep: 0,   cap: 6,  season: [1, 1, 1, 1], helper: true },
  farm:  { name: 'Farm bot',     slots: 'FMPT',  base: 90, rep: 300, cap: 15, season: [1.3, 1.2, 1, 0.5], minGrade: 1, stage: 1 }, // Workshop's new type (name is a placeholder)
};
const SELLABLE = ['clean', 'deliv', 'secur', 'farm'];

// market: days to sell = 1 + 8m + 11m^2, m = how far over value. Past double never sells.
const sellDays = m => m < 0 ? 0 : m > 1 ? Infinity : 1 + 8 * m + 11 * m * m;
const OVER_CAP = 3;        // past a type's buyers this season, it sells 3x slower
const REP_SPEED = r => Math.min(0.2, r / 1000); // reputation trims up to 20% off the wait
const QUALITY = [1, 1.1, 1.2]; // by Tools level

// order board
const BOARD = { size: 3, every: 3, life: 10, repOn: 3, repMiss: 6, dueBase: 3, dueEach: 2 }; // deadline = dueBase + dueEach per robot, in days
const RESCUE = { cash: 60, worth: 150, fee: 30, qty: 2, due: 6 }; // comes when cash < $60 (not one robot's parts) AND everything you own < $150

// Garage upgrades: lv starts at 1 (0 for part-making and helper). cost[i] = price of level i+1 (null = start)
const UPGRADES = {
  bench:  { name: 'Workbench',      cost: [null, 150, 400], start: 1, what: ['Build one robot at a time', 'Every step by hand 25% faster', 'Work on two robots at once'] },
  tools:  { name: 'Tools',          cost: [null, 200, 500], start: 1, what: ['Build quality 1.0', 'Quality 1.1, and standard-grade parts', 'Quality 1.2'] },
  shelf:  { name: 'Parts shelf',    cost: [null, 100, 250], start: 1, what: ['Holds 6 parts', 'Holds 12 parts', 'Holds 24 parts'] },
  market: { name: 'Market shelves', cost: [null, 120, 300], start: 1, what: ['2 listing slots', '3 listing slots', '5 listing slots'] },
  make:   { name: 'Part-making',    cost: [150, 350, 600], start: 0, rep: 25, what: ['Make Frames and Tools', 'Also Motors and Power', 'Also Brains'] },
  helper: { name: 'Helper bay',     cost: [200, 300, 500], start: 0, needs: 'make', what: ['Helper blueprint, room for one helper', 'Helpers work 25% faster', 'Room for a second helper'] },
};
const SHELF = [6, 12, 24], MARKET = [2, 3, 5];
const GARAGE = { rep: 250, helpers: 2, move: 2000 };
const RETRAIN = DAY;       // retraining a helper takes one game day

// ---------- Workshop (stage 2). Paper-tested in dev/ladder-sim.js: 105-119 days, reputation and the line take turns as the limit.
// Everything comes with you from the Garage. Stations replace benches: one per step, and a robot moves down the line.
const WORKSHOP = {
  up: {
    stations:  { name: 'Stations',          cost: [null, 1500, 3500], start: 1, what: ['A line with one station per step', 'One extra station (double a slow step)', 'Three extra stations'] },
    bays:      { name: 'Helper bays',       cost: [null, 1200, 3000], start: 1, what: ['Room for 3 helpers', 'Room for 4, and helpers 25% faster', 'Room for 6 helpers'] },
    partbench: { name: 'Part-making bench', cost: [null, 1500, 4000], start: 1, what: ['Make any part by hand', 'A helper can run the part bench', 'Parts made twice as fast'] },
    store:     { name: 'Storeroom',         cost: [null, 800, 2000],  start: 1, what: ['60 materials, 36 parts', '120 materials, 60 parts', '200 materials, 100 parts'] },
    wmarket:   { name: 'Market shelves',    cost: [null, 900, 2200],  start: 1, what: ['6 listing slots', '8 listing slots', '10 listing slots'] },
    salvage:   { name: 'Salvage table',     cost: [600, 1500, 3000],  start: 0, what: ['Buy junk lots and take them apart', 'Less waste, 20% faster', 'Better finds, and trade-ins from orders'] },
  },
  extra: [0, 1, 3], bays: [3, 4, 6], bin: [60, 120, 200], shelf: [36, 60, 100], market: [6, 8, 10],
  board: { size: 4, every: 2, big: 0.35, bigQ: [3, 5] },
  goal: { rep: 700, helpers: 6, move: 12000 },
};
// junk lots: units of materials picked by the mix chances, a chance of a working cheap part, a small chance of alloy.
// Balance (Dylan): never far better than buying materials. Paper test: about even in a normal season, up to ~13% better in a pricey one at level 3.
const JUNK = [
  { k: 'pile',  name: 'Scrap pile',           price: 20, units: [5, 6], mix: { metal: 0.45, wire: 0.25, plastic: 0.3 }, part: 0.08, from: 'FMPT', alloy: 0.02, time: 30 },
  { k: 'clean', name: 'Broken cleaning bot',  price: 30, units: [6, 9], mix: { metal: 0.5, wire: 0.3, plastic: 0.2 }, part: 0.12, from: 'FMP', alloy: 0.02, time: 40 },
  { k: 'deliv', name: 'Wrecked delivery bot', price: 45, units: [6, 8], mix: { metal: 0.35, wire: 0.25, plastic: 0.15, chips: 0.25 }, part: 0.1, from: 'B', alloy: 0.03, time: 50 },
];
const SALVAGE = { units: [1, 1.06, 1.12], part: [0, 0.02, 0.04], time: [1, 0.8, 0.8], boardSize: 3, refresh: 5, queue: 3, tradeIn: 0.3, alloySell: 30 };

const api = { DAY, YEAR, SEASON, SEASONS, TEST, MATS, MAT_BIN, PARTS, ORDER, GRADES, MAKE_TIME, SELL_PART, SELL_MAT, BOTS, SELLABLE, sellDays, OVER_CAP, REP_SPEED, QUALITY, BOARD, RESCUE, UPGRADES, SHELF, MARKET, GARAGE, RETRAIN, WORKSHOP, JUNK, SALVAGE };
if (typeof module != 'undefined') module.exports = api; else root.D = api;
})(this);
