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

## How rounds work

Every round's result is drawn **once, when the wager is placed** (`js/outcome.js`), before the battle starts.
The battle (`js/battle.js`) is then staged to land on that result:

- a hidden director scales raider and defender damage so progress follows a randomised pacing curve;
- your ship's cannons top up any shortfall, and damage is clamped so progress can never pass the drawn value;
- at the planned end the fight closes by bridge destruction, a wiped boarding party, or the clock.

Boarding method, targets and broadsides change how the fight looks, not what it pays. Rival and allied captains are bots.
The in-game **How it works** screen states all of this to the player, along with the win chances and return-to-player.

| Mode | Rule | Payout |
| --- | --- | --- |
| Abandon Ship | Destroy the captain's bridge in time | wager × 1.95 on a win (48.7%) |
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
| `js/models.js` | Procedural low-poly ships, pirates, assets, sea |
| `js/harbor.js`, `js/main.js` | Home scene, menus, round flow |
| `sw.js`, `manifest.webmanifest` | PWA shell (bump `VERSION` in `sw.js` on each deploy) |

## Before real money

Gold here is play money in `localStorage`. For real wagering the draw in `outcome.js` has to move to a server with a
certified RNG and a wallet (Gnarcadia / Gnarcoin), and the game needs the licensing, age/KYC checks and
responsible-play limits of the markets it runs in. Keep the in-game disclosure of chance-based outcomes and bot opponents.
