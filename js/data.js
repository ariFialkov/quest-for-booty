// Static game data: currencies, pirates, assets, names, house config.
// Values the design doc left blank are filled with starting values here.

export const CUR = {       // icon = name in icons.js
  gold:   { name: 'Gold',      icon: 'gold',   color: '#ffc93c' },
  silver: { name: 'Silver',    icon: 'silver', color: '#b8c4d6' },
  powder: { name: 'Gunpowder', icon: 'powder', color: '#ff7a59' },
  rum:    { name: 'Rum',       icon: 'rum',    color: '#c9783a' },
  jewels: { name: 'Jewels',    icon: 'jewels', color: '#5ad1ff' },
};

// How much of each currency one gold buys (doc: 100:1, 40:1, 25:1; jewels filled in).
export const PER_GOLD = { gold: 1, silver: 100, powder: 40, rum: 25, jewels: 0.05 };

// House / round configuration. All betting maths lives in outcome.js and reads this.
export const HOUSE = {
  fee: 0.05,              // wager fee taken from winnings (Abandon Ship / defences)
  abandonWinProb: 0.487,  // => RTP = 0.487 * 1.95 ≈ 95%
  defendWinProb: 0.487,
  // Pillage: fraction of ship value plundered. Payout = wager * 2 * fraction. Mean ≈ 0.474 => RTP ≈ 95%
  pillageBands: [
    { p: 0.06, min: 1.0,  max: 1.0 },
    { p: 0.34, min: 0.5,  max: 0.85 },
    { p: 0.42, min: 0.25, max: 0.5 },
    { p: 0.18, min: 0.05, max: 0.25 },
  ],
  minWager: 5,
  abandonSeconds: 100,    // doc says 6 minutes; shortened for web play, tune freely
  pillageSeconds: 75,
  idleHours: 72,
};

// lvl = ship class (1-6)
export const maxWagerForLevel = (lvl) => Math.round(25 * Math.pow(lvl, 1.6) / 5) * 5;
export const defenderSlots = (lvl) => 3 + lvl * 2;
export const raidPartyCap = (lvl) => 6 + lvl * 3;

// look: body colour, scale, hat (bandana|tricorn|cap|none|chef|captain), weapon, special shape
const P = (id, name, o) => ({ id, name, upgrades: [], range: 0.9, speed: 2.2, rate: 1.0, unlock: 1, ...o });
export const PIRATES = [
  P('bo', 'Bandana Bo', { desc: 'Basic infantry with a bandana, an eyepatch and a cutlass.', weapon: 'Cutlass', dmg: 12, hp: 70, speed: 2.4, rate: 0.9, cost: 20, upgrades: ['Brutal Bo', 'Booty-crazed Bo'], look: { body: '#ff5a5f', hat: 'bandana', hatColor: '#e63946', weapon: 'sword' } }),
  P('ivan', 'Ironhook Ivan', { desc: 'Big, bearded and hook-handed. Soaks up punishment.', weapon: 'Ironhook', dmg: 18, hp: 150, speed: 1.9, rate: 1.1, cost: 45, upgrades: ['Steelhook Ivan', 'Firehook Ivan'], look: { body: '#3a6ea5', scale: 1.25, hat: 'none', beard: '#5b3a1e', weapon: 'hook' } }),
  P('jack', 'Flintlock Jack', { desc: 'Quick-draw pistolier who fights from a distance.', weapon: 'Flintlock pistol', dmg: 14, hp: 55, range: 5, rate: 1.3, cost: 40, upgrades: ['Blackpowder Jack', 'Never-look-back Jack'], look: { body: '#2a9d8f', hat: 'tricorn', hatColor: '#264653', weapon: 'pistol' } }),
  P('connor', 'Carpenter Connor', { desc: 'Overalls, pub cap, pipe. Takes structures apart twice as fast.', weapon: 'Mallet', dmg: 10, hp: 80, cost: 50, unlock: 2, vsAsset: 2.2, upgrades: ['Master Carpenter Connor'], look: { body: '#6a994e', hat: 'cap', hatColor: '#606c38', weapon: 'mallet' } }),
  P('monkey', 'Powder Monkey', { desc: 'Lobs mini powder kegs. Small, fast, explosive.', weapon: 'Powder mini-kegs', dmg: 22, hp: 40, range: 4, speed: 3.0, rate: 1.8, cost: 60, unlock: 2, vsAsset: 1.6, upgrades: ['Grenade Ape', 'Dynamite Gorilla'], look: { body: '#8d5a34', skin: '#c99a6b', scale: 0.8, hat: 'bandana', hatColor: '#ffc93c', weapon: 'keg' } }),
  P('lou', 'Lookout Lou', { desc: 'Long-range musketeer from the crow\'s nest.', weapon: 'Flintlock musket', dmg: 20, hp: 50, range: 7.5, rate: 2.0, cost: 70, unlock: 3, upgrades: ['Barrelman Lou', 'Rope Ninja'], look: { body: '#577590', hat: 'bandana', hatColor: '#f8f9fa', weapon: 'musket' } }),
  P('carl', 'Compass Carl', { desc: 'Navigator. Boosts mining and diving assets while in your crew.', weapon: 'Telescope', dmg: 8, hp: 60, cost: 80, unlock: 3, upgrades: ['Sextant Sam'], look: { body: '#e9c46a', hat: 'tricorn', hatColor: '#1d3557', weapon: 'scope' } }),
  P('bart', 'Bosun Bart', { desc: 'Harpoon gunner who pins down defenders.', weapon: 'Harpoon gun', dmg: 26, hp: 90, range: 5.5, rate: 2.2, cost: 90, unlock: 4, upgrades: ['Boatswain Bartholomew', 'Ultimate Bosun'], look: { body: '#f4a261', hat: 'cap', hatColor: '#1d3557', weapon: 'musket' } }),
  P('gunnar', 'Gunner Gunnar', { desc: 'Blunderbuss at close quarters.', weapon: 'Flintlock blunderbuss', dmg: 30, hp: 100, range: 2.6, rate: 1.9, cost: 100, unlock: 4, upgrades: ['Double Gunner Gunnar', 'Machine Gunner Gunnar'], look: { body: '#9d4edd', hat: 'bandana', hatColor: '#3c096c', weapon: 'pistol', scale: 1.1 } }),
  P('pablo', 'Peg-leg Pablo', { desc: 'Heavy axe, heavier swing.', weapon: 'Pirate axe', dmg: 34, hp: 130, speed: 1.7, rate: 1.5, cost: 110, unlock: 5, upgrades: ['Mech-leg Pablo', 'El Ciborg'], look: { body: '#bc4749', hat: 'tricorn', hatColor: '#6a040f', weapon: 'axe', scale: 1.15 } }),
  P('cannonier', 'Le Cannonier', { desc: 'Carries his own black cannon. Devastating versus structures.', weapon: 'Black cannon', dmg: 45, hp: 90, range: 6.5, speed: 1.5, rate: 3.0, cost: 150, unlock: 6, vsAsset: 2, upgrades: ['Le Deluxe Cannonier', 'Le Supreme Cannonier'], look: { body: '#1d3557', hat: 'tricorn', hatColor: '#e63946', weapon: 'cannon', scale: 1.1 } }),
  P('whaler', 'Old Whaler', { desc: 'Throws lances with unsettling accuracy.', weapon: 'Throwing lance', dmg: 32, hp: 85, range: 6, rate: 2.0, cost: 130, unlock: 6, upgrades: ['Seasoned Mariner', 'Lance Wizard'], look: { body: '#adb5bd', beard: '#f8f9fa', hat: 'cap', hatColor: '#495057', weapon: 'musket' } }),
  P('pete', 'Parrot Pete', { desc: 'Dive-bombing parrot. Fast and hard to hit.', weapon: 'Talons', dmg: 12, hp: 45, speed: 3.6, rate: 0.6, cost: 90, unlock: 5, upgrades: ['Feathered Nightmare'], look: { body: '#38b000', skin: '#ffd60a', scale: 0.6, hat: 'none', weapon: 'none' } }),
  P('crab', 'Humungous Crab', { desc: 'Slow, massive, and great at absorbing fire.', weapon: 'Pinchers', dmg: 20, hp: 420, speed: 1.1, rate: 1.6, cost: 160, unlock: 7, upgrades: ['Armoured Crab'], look: { shape: 'crab', body: '#ef476f', scale: 1.3 } }),
  P('croc', 'Doc Croc', { desc: 'Bites enemies, patches up friends.', weapon: 'Claws', dmg: 16, hp: 140, cost: 170, unlock: 8, heal: 6, upgrades: ['Cold-blooded Healer'], look: { body: '#f8f9fa', skin: '#52b788', hat: 'none', weapon: 'none', scale: 1.1 } }),
  P('bros', 'Brute Bros', { pair: true, desc: 'Two brothers on one card. They fight side by side but each picks his own fights.', weapon: 'Fists, daggers', dmg: 24, hp: 160, rate: 0.7, cost: 180, unlock: 8, upgrades: ['Brass Knuckle Bros', 'Terror Triplets'], look: { body: '#343a40', hat: 'bandana', hatColor: '#ffc93c', weapon: 'none', scale: 1.2 } }),
  P('mcgear', 'Buccaneer McGear', { desc: 'Double pistols and a bag of grenades.', weapon: 'Double flintlocks, grenades', dmg: 28, hp: 110, range: 5, rate: 0.9, cost: 220, unlock: 9, upgrades: ['Run-in-Fear McGear'], look: { body: '#fb8500', hat: 'tricorn', hatColor: '#023047', weapon: 'pistol' } }),
  P('cook', 'The Cook', { desc: 'Kitchen knives, pots, pans, and a short temper.', weapon: 'Kitchen knives', dmg: 20, hp: 120, rate: 0.6, cost: 140, unlock: 7, upgrades: ['The Chef'], look: { body: '#f8f9fa', hat: 'chef', hatColor: '#ffffff', weapon: 'sword' } }),
  P('clash', 'Captain Clash', { desc: 'Pistol in one hand, cutlass in the other. Leads from the front.', weapon: 'Flintlock pistol, cutlass', dmg: 40, hp: 260, range: 3.5, rate: 1.0, cost: 400, unlock: 10, max: 1, upgrades: ['Admiral Clash'], look: { body: '#14213d', hat: 'captain', hatColor: '#14213d', weapon: 'sword', scale: 1.25 } }),
  P('bluebeard', 'Blue Beard', { desc: 'Blue pistols, blue cutlasses, blue daggers. Blue everything.', weapon: 'Blue arsenal', dmg: 55, hp: 320, range: 4, rate: 0.9, cost: 30, costCur: 'jewels', unlock: 12, max: 1, look: { body: '#4361ee', beard: '#4cc9f0', hat: 'captain', hatColor: '#3a0ca3', weapon: 'sword', scale: 1.3 } }),
  P('davy', 'Davy Jones', { desc: 'Nobody is quite sure whose side he is on.', weapon: 'The deep', dmg: 70, hp: 500, range: 2, rate: 1.2, cost: 80, costCur: 'jewels', unlock: 15, max: 1, look: { body: '#2d6a4f', skin: '#74c69d', beard: '#1b4332', hat: 'captain', hatColor: '#081c15', weapon: 'hook', scale: 1.4 } }),
];
export const PIRATE = Object.fromEntries(PIRATES.map(p => [p.id, p]));
// Archetype behaviour: what each pirate goes for once aboard, and how they get across.
export const PREFS = {
  crew: { label: 'Enemy crew', icon: 'swords' }, guns: { label: 'Guns', icon: 'gun' }, structs: { label: 'Structures', icon: 'wall' },
  loot: { label: 'Mills, stills, mines', icon: 'gear' }, bridge: { label: 'The bridge', icon: 'flag' },
};
const PREF = { bo: 'crew', ivan: 'crew', bros: 'crew', cook: 'crew', pete: 'crew', gunnar: 'crew', croc: 'crew', jack: 'guns', lou: 'guns', bart: 'guns', whaler: 'guns', mcgear: 'guns', crab: 'guns',
  connor: 'structs', monkey: 'structs', cannonier: 'structs', carl: 'loot', pablo: 'bridge', clash: 'bridge', bluebeard: 'bridge', davy: 'bridge' };
const BOARD = { jack: 'grapple', bart: 'grapple', whaler: 'grapple', lou: 'swing', monkey: 'swing', pete: 'swing', mcgear: 'swing', cannonier: 'cannon', crab: 'cannon', pablo: 'cannon' };
export const BOARD_LABEL = { plank: 'Walks the plank', grapple: 'Grapples across', swing: 'Swings over', cannon: 'Fired from a cannon' };
PIRATES.forEach(p => { p.costCur = p.costCur || 'rum'; p.pref = PREF[p.id] || 'crew'; p.board = BOARD[p.id] || 'plank'; });
// Battle items: every raid carries a fixed supply.
export const ITEMS = [
  { key: 'broadside', name: 'Broadside', icon: 'bomb', n: 3, desc: 'Cannon volley anywhere on the enemy ship' },
  { key: 'rum', name: 'Rum', icon: 'rum', n: 2, desc: 'Heals your pirates around the drop' },
];
export const PROD_SPEED = 12;   // prototype pacing: production runs 12x the listed hourly rate so the harbour stays lively

// kind drives the 3D model + behaviour: gun (ranged), trap (hidden hazard), prod (produces currency), struct, special
const A = (id, name, cat, kind, o) => ({ id, name, cat, kind, unlock: 1, max: 3, hp: 200, ...o });
export const ASSETS = [
  // --- Defences (gunpowder) ---
  A('bucket', 'Water Bucket', 'defense', 'trap', { cost: 30, dmg: 8, model: 'bucket', desc: 'Slippery decks slow boarders down.' }),
  A('kegs', 'Powder Kegs', 'defense', 'trap', { cost: 60, dmg: 45, model: 'keg', desc: 'Hidden. Goes boom when boarders wander close.' }),
  A('spring', 'Spring Trap', 'defense', 'trap', { cost: 80, dmg: 30, model: 'spike', unlock: 2, desc: 'Hidden. Launches a boarder overboard.' }),
  A('swivel', 'Swivel Gun', 'defense', 'gun', { cost: 90, hp: 160, dmg: 10, range: 9, rate: 1.4, model: 'swivel', max: 4, desc: 'Light, fast rail gun.' }),
  A('lashers', 'Deck Lashers', 'defense', 'gun', { cost: 120, hp: 180, dmg: 14, range: 3, rate: 1.0, model: 'lasher', unlock: 2, desc: 'Whipping ropes that punish anyone nearby.' }),
  A('oilhose', 'Fish Oil Hose', 'defense', 'gun', { cost: 140, hp: 150, dmg: 6, range: 6, rate: 0.5, model: 'swivel', unlock: 3, desc: 'Sprays slick fish oil across the deck.' }),
  A('cannon', 'Black Cannon', 'defense', 'gun', { cost: 200, hp: 280, dmg: 34, range: 13, rate: 3.2, model: 'cannon', unlock: 3, max: 4, desc: 'The classic. Slow, loud, effective.' }),
  A('trapdoor', 'Trap Door', 'defense', 'trap', { cost: 160, dmg: 40, model: 'spike', unlock: 4, desc: 'Hidden. Drops boarders into the hold.' }),
  A('catapult', 'Catapult', 'defense', 'gun', { cost: 260, hp: 240, dmg: 40, range: 15, rate: 4.0, model: 'catapult', unlock: 4, max: 2, desc: 'Lobs debris at approaching boarders.' }),
  A('blades', 'Blade Railings', 'defense', 'trap', { cost: 180, dmg: 25, model: 'spike', unlock: 5, desc: 'Hidden. Makes climbing aboard a bad idea.' }),
  A('smoke', 'Smoke Mine', 'defense', 'trap', { cost: 150, dmg: 12, model: 'keg', unlock: 5, desc: 'Hidden. Blinds a boarding party.' }),
  A('grinder', 'Deck Grinder', 'defense', 'gun', { cost: 320, hp: 320, dmg: 22, range: 2.5, rate: 0.6, model: 'lasher', unlock: 6, max: 2, desc: 'Spinning deck blades.' }),
  A('ballista', 'Ballista', 'defense', 'gun', { cost: 340, hp: 220, dmg: 48, range: 14, rate: 3.0, model: 'catapult', unlock: 6, max: 2, desc: 'Giant crossbow. Great against big targets.' }),
  A('anvil', 'Swinging Anvil', 'defense', 'trap', { cost: 300, dmg: 60, model: 'spike', unlock: 7, desc: 'Hidden. Exactly what it sounds like.' }),
  A('spikes', 'Spike Trap', 'defense', 'trap', { cost: 220, dmg: 35, model: 'spike', unlock: 7, desc: 'Hidden. Pointy.' }),
  A('harpoon', 'Harpoon', 'defense', 'gun', { cost: 380, hp: 240, dmg: 38, range: 12, rate: 2.2, model: 'swivel', unlock: 8, max: 3, desc: 'Reels boarders in.' }),
  A('blender', 'Blender Mast', 'defense', 'gun', { cost: 520, hp: 420, dmg: 30, range: 4, rate: 0.7, model: 'lasher', unlock: 10, max: 1, desc: 'A mast with a rotating surprise.' }),
  A('anchor', 'Anchor Trap', 'defense', 'trap', { cost: 420, dmg: 80, model: 'spike', unlock: 11, desc: 'Hidden. Drops an anchor on the plank.' }),
  A('trebuchet', 'Trebuchet', 'defense', 'gun', { cost: 700, hp: 360, dmg: 70, range: 18, rate: 5.0, model: 'catapult', unlock: 12, max: 1, desc: 'Superior siege engineering, now seaborne.' }),
  // --- Construction (silver) ---
  A('barricade', 'Barricade', 'construction', 'struct', { cost: 250, hp: 300, model: 'barricade', max: 4, desc: 'Blocks and stalls boarders.' }),
  A('swingrope', 'Swing Rope', 'construction', 'struct', { cost: 300, hp: 80, model: 'rope', max: 1, desc: 'Lets your raiders swing across faster.' }),
  A('zipline', 'Zip Line', 'construction', 'struct', { cost: 500, hp: 80, model: 'rope', max: 1, unlock: 3, desc: 'Fast boarding from the crow\'s nest.' }),
  A('hull', 'Reinforced Hull Plate', 'construction', 'struct', { cost: 700, hp: 500, model: 'plate', max: 4, unlock: 2, desc: 'Thicker ship, bigger wagers.' }),
  A('nest', 'Crow\'s Nest', 'construction', 'struct', { cost: 800, hp: 150, model: 'crate', max: 1, unlock: 3, desc: 'Lookouts see further.' }),
  A('crane', 'Cargo Crane', 'construction', 'struct', { cost: 900, hp: 220, model: 'crane', max: 1, unlock: 4, desc: 'Hauls booty aboard.' }),
  A('hornets', 'Hornets Nest', 'construction', 'gun', { cost: 1100, hp: 120, dmg: 5, range: 5, rate: 0.4, model: 'crate', max: 1, unlock: 5, desc: 'Angry, buzzing area denial.' }),
  A('wingdeck', 'Wing Deck', 'construction', 'struct', { cost: 2000, hp: 400, model: 'plate', max: 2, unlock: 8, desc: 'Hinged deck that flips up to reveal hidden defences.' }),
  A('divebell', 'Diving Bell', 'construction', 'prod', { cost: 2400, hp: 200, model: 'bell', max: 1, unlock: 7, produces: { cur: 'jewels', perHour: 1 }, desc: 'With Compass Carl aboard, dives for jewels.' }),
  A('trawler', 'Treasure Trawler', 'construction', 'prod', { cost: 1800, hp: 200, model: 'crane', max: 1, unlock: 6, produces: { cur: 'silver', perHour: 260 }, desc: 'Drags the seabed for silver.' }),
  A('mine', 'Extruding Mine Shaft', 'construction', 'prod', { cost: 500, hp: 220, model: 'mine', max: 2, produces: { cur: 'silver', perHour: 150 }, desc: 'Mines silver from the shallows.' }),
  A('magnet', 'Magnetic Underbelly', 'construction', 'struct', { cost: 2600, hp: 300, model: 'plate', max: 1, unlock: 9, desc: 'Cannonballs curve away. Mostly.' }),
  A('mill1', 'Crude Powder Mill', 'construction', 'prod', { cost: 300, hp: 180, model: 'mill', max: 2, produces: { cur: 'powder', perHour: 70 }, desc: 'Grinds out gunpowder.' }),
  A('mill2', 'Buccaneer\'s Powder Mill', 'construction', 'prod', { cost: 900, hp: 240, model: 'mill', max: 2, unlock: 4, produces: { cur: 'powder', perHour: 160 }, desc: 'More powder, fewer accidents.' }),
  A('mill3', 'Master Gunner\'s Mill', 'construction', 'prod', { cost: 2200, hp: 320, model: 'mill', max: 1, unlock: 8, produces: { cur: 'powder', perHour: 340 }, desc: 'Industrial-grade boom.' }),
  A('still1', 'Makeshift Still', 'construction', 'prod', { cost: 300, hp: 160, model: 'still', max: 2, produces: { cur: 'rum', perHour: 45 }, desc: 'Drips out rum.' }),
  A('still2', 'Seafarer\'s Still', 'construction', 'prod', { cost: 900, hp: 220, model: 'still', max: 2, unlock: 4, produces: { cur: 'rum', perHour: 100 }, desc: 'A proper copper pot.' }),
  A('still3', 'Captain\'s Distillery', 'construction', 'prod', { cost: 2200, hp: 300, model: 'still', max: 1, unlock: 8, produces: { cur: 'rum', perHour: 220 }, desc: 'Top-shelf output.' }),
  A('navstation', 'Treasure Navigation Station', 'construction', 'prod', { cost: 1500, hp: 180, model: 'crate', max: 1, unlock: 5, produces: { cur: 'silver', perHour: 200 }, desc: 'Charts courses to silver wrecks.' }),
  A('scanner', 'Deep Sea Vein Scanner', 'construction', 'prod', { cost: 3200, hp: 180, model: 'bell', max: 1, unlock: 10, produces: { cur: 'jewels', perHour: 2 }, desc: 'Finds jewel veins under the keel.' }),
  // --- Special (jewels) ---
  A('warparrot', 'War Parrot', 'special', 'gun', { cost: 15, hp: 120, dmg: 16, range: 10, rate: 1.0, model: 'crate', max: 1, unlock: 4, desc: 'Patrols the deck and pecks at boarders.' }),
  A('pinnace', 'Pinnace', 'special', 'struct', { cost: 25, hp: 260, model: 'crate', max: 1, unlock: 6, desc: 'A small escort boat for flanking raids.' }),
  A('tempest', 'Tempest Materializer', 'special', 'gun', { cost: 60, hp: 300, dmg: 50, range: 20, rate: 6, model: 'bell', max: 1, unlock: 10, desc: 'Summons a very local storm.' }),
  A('figurehead', 'Figurehead Overwatch', 'special', 'gun', { cost: 40, hp: 340, dmg: 28, range: 16, rate: 2, model: 'catapult', max: 1, unlock: 8, desc: 'The figurehead has eyes. And a cannon.' }),
  A('kraken', 'Kraken', 'special', 'gun', { cost: 150, hp: 600, dmg: 80, range: 20, rate: 5, model: 'bell', max: 1, unlock: 14, desc: 'Release it.' }),
];
export const ASSET = Object.fromEntries(ASSETS.map(a => [a.id, a]));
const CAT_CUR = { defense: 'powder', construction: 'silver', special: 'jewels' };
// Ship class (1-6) that unlocks each thing, derived from the original 1-15 unlock levels.
export const tierOf = (u) => u <= 2 ? 1 : u <= 4 ? 2 : u <= 6 ? 3 : u <= 8 ? 4 : u <= 11 ? 5 : 6;
const BIG = ['catapult', 'trebuchet', 'ballista', 'mill2', 'mill3', 'still3', 'crane', 'trawler', 'divebell', 'tempest', 'kraken', 'scanner'];   // 2x2 deck footprint
ASSETS.forEach(a => { a.cur = CAT_CUR[a.cat]; a.unlock = tierOf(a.unlock); a.size = BIG.includes(a.id) ? 2 : 1; a.model = a.id; });   // every asset has its own 3D model (assets3d.js)
PIRATES.forEach(p => { p.unlock = tierOf(p.unlock); p.look.id = p.id; });

// Built-in structures every ship has (not purchasable).
export const BRIDGE = { id: 'bridge', name: "Captain's Bridge", kind: 'struct', model: 'bridge', hp: 900, weight: 6 };
export const MAINMAST = { id: 'mainmast', name: 'Mainmast', kind: 'struct', model: 'mastbase', hp: 380, weight: 2 };
export const STASH = { id: 'stash', name: 'Jewel Stash', kind: 'struct', model: 'chest', hp: 200, weight: 3 };

export const goldValue = (cost, cur) => cost / PER_GOLD[cur];

export const CAPTAIN_NAMES = [
  "Redbeard Rosa", "One-Eyed Odette", "Salty Sven", "Mad Marguerite", "Barnacle Bill", "Calico Kate",
  "Long Tom Silver", "Squid-Ink Sid", "Bloody Mary Read", "Rusty Rackham", "Scurvy Stu", "Black-Sail Bea",
  "Cutthroat Cam", "Driftwood Dan", "Ironjaw Imani", "Jolly Joaquin", "Keelhaul Kenji", "Lucky Lorenzo",
  "Marauder Mei", "Nine-Lives Noor", "Old Salt Olu", "Plunderin' Priya", "Quartermaster Quinn", "Reef Shark Rafa",
  "Stormy Saoirse", "Tidewater Tariq", "Undertow Uma", "Viper Vasquez", "Whalebone Wes", "Yardarm Yuki",
];
export const SHIP_NAMES = [
  'The Salty Wench', 'Sea Hag', 'Crimson Gull', 'The Bilge Rat', 'Neptune\'s Grudge', 'Rum Runner', 'The Gilded Eel',
  'Widow\'s Wake', 'Thunder Cod', 'The Leaky Queen', 'Black Pearl Onion', 'Storm Petrel', 'The Brazen Barnacle', 'Dead Calm',
];
export const PALETTES = [
  { hull: '#8d5524', trim: '#ffc93c', sail: '#fff8e7', flag: '#14213d' },
  { hull: '#6b3a2a', trim: '#e63946', sail: '#ffe5d9', flag: '#e63946' },
  { hull: '#3d405b', trim: '#81b29a', sail: '#f4f1de', flag: '#81b29a' },
  { hull: '#5e3023', trim: '#4cc9f0', sail: '#f1faee', flag: '#4361ee' },
  { hull: '#7f4f24', trim: '#f77f00', sail: '#fefae0', flag: '#9d4edd' },
  { hull: '#4a4e69', trim: '#f2e9e4', sail: '#ffcad4', flag: '#c9184a' },
];
export const PLAYER_PALETTE = { hull: '#9c5a2c', trim: '#ffc93c', sail: '#ffffff', flag: '#ff5a5f' };
