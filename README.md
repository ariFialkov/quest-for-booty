# Quest for Booty

A 3D pirate raiding game for mobile and desktop, installable as a PWA. Build up your ship, recruit a crew,
wager gold on raids against rival captains, and defend against their raids on you.

No build step: plain ES modules + a vendored copy of three.js.

## Run

Serve the folder over HTTP (modules and the service worker don't work from `file://`):

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`. Hosting the folder on any static HTTPS host (e.g. GitHub Pages) makes it installable.
Append `?speed=5` to the URL to fast-forward battles while testing.

## Ships

The ship is the player's "town hall". Six classes (`js/ships.js`), each a bigger hull with more deck areas and attachments:

| Class | Ship | Adds |
| --- | --- | --- |
| 1 | Sloop | Main deck, mainmast, captain's bridge |
| 2 | Brigantine | Forecastle, foremast, davits & rowboat, gun deck |
| 3 | Frigate | Poop deck, mizzenmast, stern gallery, capstan |
| 4 | Galleon | Extended poop deck, observation tower, quarter galleries, stern lanterns |
| 5 | Man-o'-War | Wing decks, observation prow, second gun deck |
| 6 | Leviathan | Aft tower, floating bow deck, bonaventure mast, gilded trim |

Refitting to the next class (Shipyard → Ship) adds deck cells, raises the wager cap, raid-party and defender counts, and unlocks
new assets and crew. Every ship is generated procedurally into a single vertex-coloured mesh, so all classes share one style.
Rival ships use the same classes and get an auto-generated layout.

Each class has a **deck grid** that follows the hull (1×1 cells; big assets take 2×2). In the harbour, tap any asset to see what it
is and does (guns show their range ring, traps are marked hidden), then drag it to another cell. **Edit deck** switches to a
top-down view with the rigging hidden and every asset labelled. The layout you set is the layout raiders face.

## Screens

1. **Harbour** – your ship as a living base. Crew walk to stills, mills and mines and work them; tap a building's tag to collect. Things bought in the Shipyard are built on deck by a carpenter with a timer.
2. **Scouting** – after a water-flood transition, a rival ship sits on the horizon seen from your forecastle. *Next ship* to pass, pick mode and wager, *Attack*.
3. **Approach** – top-down view; choose Port or Starboard.
4. **First boarding** – camera down the gap between the hulls as you pull alongside.
5. **Battle** – Overwatch camera. Drag (or tap-select then tap) troops and items from the deck at the bottom onto your own ship or any enemy deck section you have captured. Each pirate type boards its own way and picks its own targets (`pref` / `board` in `js/data.js`). Tap a pirate for **Focused mode** (third-person follow with name/tier labels).
6. **Damage assessment** – the camera circles the wreck behind the result panel.

## How rounds work

Every round's result is drawn **once, when the wager is placed** (`js/outcome.js`), before the battle starts.
The battle (`js/battle.js`) is then staged to land on that result:

- a hidden director scales raider and defender damage so progress follows a randomised pacing curve;
- your ship's cannons top up any shortfall, and damage is clamped so progress can never pass the drawn value;
- at the planned end the fight closes by bridge destruction, a wiped boarding party, or the clock.

Troop and item placement changes how the fight looks, not what it pays. Rival and allied captains are bots.
The tutorial says the result is a random draw at the wager step, and **Help → Fair play** states all of this to the player along with the win chances and return-to-player.

| Mode | Rule | Payout |
| --- | --- | --- |
| Destroy (internally `abandon`) | Destroy the captain's bridge in time | wager × 1.95 on a win (48.7%) |
| Pillage | Each asset is a share of the ship | wager × 2 × share plundered |
| Defence | Pass / Double down / Insurance, then watch the replay | stake × 1.95 if your ship holds |

All three are tuned to ~95% return to player in `HOUSE` (`js/data.js`).

## Layout

| File | Purpose |
| --- | --- |
| `js/data.js` | Pirates, assets, currencies, house config (starting values for everything the design doc left blank) |
| `js/outcome.js` | RNG, payouts, pacing plan |
| `js/state.js` | Save game, economy, ship level, rivals, incoming raids |
| `js/battle.js` | Real-time battle, director, HUD |
| `js/ships.js` | Ship classes, deck grid, procedural ship builder, layout helpers |
| `js/build.js` | Shared geometry builder (vertex-coloured, flat-shaded meshes) used by ships, assets and pirates |
| `js/assets3d.js` | One detailed model per deck asset (45 + bridge, mast collar, crate, rubble) |
| `js/pirates3d.js` | One detailed model per crew type: outfit, hat, beard, weapon; limbs animate |
| `js/anim.js` | Procedural animation: pirate skeleton poses (gait, combat by weapon, boarding, death, jobs) and moving asset parts |
| `js/logo.js` | The logo (HTML + inline SVG), used on the loading screen and the flood transition |
| `js/icons.js` | Custom SVG icon set (the game uses no emoji) |
| `js/tutorial.js` | First-run guided tour: points at real controls and advances on real actions |
| `js/tip.js` | Hover info cards for assets and crew |
| `js/nav.js` | Steering round deck objects, collision push-out and line-of-fire cover checks |
| `js/thumbs.js` | Portraits rendered from the 3D models for shop, crew and battle cards |
| `js/models.js` | The sea (GPU swells mirrored in JS so ships ride them, scrolling flow, wakes and spray), sky, islands, gulls |
| `js/harbor.js`, `js/scout.js`, `js/main.js` | Harbour and scouting scenes, menus, screen flow |
| `sw.js`, `manifest.json` | PWA shell (bump `VERSION` in `sw.js` on each deploy) |

## Before real money

Gold here is play money in `localStorage`. For real wagering the draw in `outcome.js` has to move to a server with a
certified RNG and a wallet (Gnarcadia / Gnarcoin), and the game needs the licensing, age/KYC checks and
responsible-play limits of the markets it runs in. Keep the in-game disclosure of chance-based outcomes and bot opponents.

## Build

There is no compile step. `./build.sh` copies the files the game needs into `build/`, ready to upload.
