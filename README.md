# Quest for Booty

A 3D pirate raiding game for mobile and desktop. Build up your ship, recruit a crew,
stake on raids against rival captains, and defend against their raids on you. Stakes, prizes and the balance run on the
Rollerz platform (Single shot engine); the game itself never draws a result.

No build step: plain ES modules + a vendored copy of three.js.

## Run

Serve the folder over HTTP (modules don't work from `file://`):

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`. Opened on its own like this, the testing server gives a demo session with a practice balance.
The game needs the platform to be reachable: there is no offline mode. Append `?speed=5` to fast-forward battles while testing.

`./build.sh` copies the uploadable files into `./build` pointing at the Rollerz **testing** environment (required for beta uploads);
`./build.sh --prod` points the two SDK script tags at production instead.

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

Refitting to the next class (Shipyard → Ship) adds deck cells, raises raid-party and defender counts, and unlocks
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

All money goes through `js/platform.js`, the only module that touches the Rollerz SDK:

1. **Boot** – `init` (Single shot engine) and `openGame` run behind the loading screen. The balance, currency format and the list of stakes come from the session. A round left open by a reload is collected here from the server's own record.
2. **Stake** – Attack (or an answer to a raid report) calls `play(stake)`. The server takes the stake and returns the prize (`totalWinAmount`). Nothing in the browser draws or computes a prize.
3. **Battle** – `js/outcome.js` turns stake + prize into a staging plan and `js/battle.js` plays the fight so it lands on it:
   a hidden director scales damage so progress follows a randomised pacing curve, cannons top up any shortfall, damage is clamped so progress can never pass the target, and the fight closes by bridge destruction, a wiped boarding party, or the clock.
4. **Settle** – the shown prize is reported to Ragency (`updateWin` as the HUD changes, `reportResult` at the end), then `collect` pays it. If collect cannot get through, the round stays on screen with a retry; it is never dropped.

| Mode | Preset | How the prize is shown |
| --- | --- | --- |
| Destroy (internally `abandon`) | `spiky` | The bridge falls exactly when the round pays; the prize is the captain's chest |
| Pillage | `ragency` | Share plundered = prize / (2 x stake), so half the ship breaks even; anything above 2 x is a clean sweep plus the captain's hoard |
| Raid reports | `spiky` | Insure / Pass / Double are the platform stakes below, at and above the rival's stake; your ship holds exactly when the round pays |

Presets are set per purpose in `PRESETS` at the top of `js/platform.js`; a name the session does not offer falls back to the engine default.

Troop and item placement changes how the fight looks, not what it pays. Rival and allied captains are bots.
The tutorial says so at the stake step, and **Help → Fair play** states all of this to the player, with the prize ranges and return the session reports.

Errors: an ended session, a blocked territory or a second window stop play with a notice (and a lobby button when the launch gave one);
an unconfirmed play asks for a reload, after which the round is recovered. On demo launches of the testing server, `?cheat=TOP_BAND`
(or `NO_WIN`, `BAND_n`) forces an outcome; it is ignored anywhere the server does not list it.

Silver, powder, rum and jewels are in-game resources kept in the browser's save. They are never money and the balance cannot buy them.

## Layout

| File | Purpose |
| --- | --- |
| `js/platform.js` | Rollerz SDK gateway: session, play, Ragency reports, collect, recovery, error sorting, money formatting |
| `js/data.js` | Pirates, assets, in-game resources, round timing |
| `js/outcome.js` | Staging plan for a battle from a server result (no money decisions) |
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
| `manifest.json` | App name, icons and colours |
| `build.sh` | Copies the uploadable files into `./build` (`--prod` for the production SDK) |

## Before real money

Gold here is play money in `localStorage`. For real wagering the draw in `outcome.js` has to move to a server with a
certified RNG and a wallet (Gnarcadia / Gnarcoin), and the game needs the licensing, age/KYC checks and
responsible-play limits of the markets it runs in. Keep the in-game disclosure of chance-based outcomes and bot opponents.

## Build

There is no compile step. `./build.sh` copies the files the game needs into `build/`, ready to upload.
