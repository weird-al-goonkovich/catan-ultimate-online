# Catan Ultimate Edition (Online Multiplayer + Smart AI Bots + Full Expansion & Map Suite)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/weird-al-goonkovich/catan-ultimate-online)

A complete, production-grade **Settlers of Catan** web game built as a single-service TypeScript monorepo (`shared/`, `server/`, `client/`) featuring whimsical **Aseprite-style pixel art**, **Daniel Linssen's `m6x11plus`** font (the Balatro font), synchronized pixel action pop-up notifications, deterministic rules, authoritative anti-cheat Socket.IO multiplayer, expansion-aware strategic AI bots, and one-click Render Blueprint deployment.

## Features

### Play Modes
- **Solo vs. AI Bots (Instant Local):** Offline-capable browser gameplay with automatic `localStorage` save & resume.
- **Online Internet Multiplayer:** Create/join rooms via 6-character code or `?room=XXXXXX` invite link, mix 2–6 Human players and AI Bots (`Casual`, `Standard`, `Ruthless`), turn timers (`Off`, `60s`, `90s`, `120s`), room chat & quick emotes, seamless `reconnectToken` rejoin, and instant host **"Replace with AI Bot"** disconnect takeover.
- **Authoritative Anti-Cheat:** Server owns all RNG and canonical `GameState`, sending per-player sanitized `PlayerGameView` payloads that mask opponent hands, unplayed Dev/Progress cards, hidden VP cards, and unrevealed Fog/Fish pools.

### 8 Primary Game Modes & 7 Stackable Extensions / Variants
1. **Classic Base Catan** (strict official rules, Bank Shortage Rule, exact DFS Longest Road with opponent split-road FAQ handling, Largest Army, Domestic & Maritime Trading).
2. **5–6 Player Extension** (30-hex Grand Island, 24 bank cards, 34 Dev Cards, Special Building Phase).
3. **Seafarers** (Ships, open-ship relocation, Pirate, Gold Fields, Fog Hex flips, Longest Trade Route, Foreign Island `+2 VP`).
4. **Cities & Knights** (2nd-placement City, Commodities, 3 Improvement Tracks, Aqueduct, Metropolises, Event Die, 3 Progress Card decks, Deployable Knights Lvl 1–3, City Walls, Merchant, Barbarian Invasions).
5. **Seafarers + Cities & Knights** (combined grand strategy mode).
6. **Explorers & Pirates** (Movable Explorer Ships with 2 cargo slots, Settlers, Crews, Harbor Settlements, Gold Economy, Pirate Lairs & Spice Council Missions).
7. **Traders & Barbarians Mini-Variants** (*Harbormaster*, *Fishermen of Catan* with Central Lake/Shoals/Old Boot, *Balanced Event Deck* 36-card exact probability deck).
8. **Oil Springs** (Oil Fields, Burn Oil for resources or Metropolis, Global Disaster Track & Coastal Floods, Sequester Oil & Champion of the Environment).
9. **Frenemies of Catan** (Altruistic deeds & Guild Favor Tokens).
10. **Historical Scenarios** (*Great Pyramid of Cheops* Blessing/Curse & *The Great Wall* 4 fortified northern sections + Steppe Raiders).
11. **Catan: New Energies** (Fossil vs. Renewable Power Plants, Global Pollution Meter & Climate Collapse victory).
12. **Friendly Robber** (toggleable house rule).

### 9 Built-In Playable Maps
1. Classic Island (3–4P)
2. Grand Island (5–6P)
3. Heading for New Shores (Seafarers)
4. The Four Islands (Seafarers)
5. The Fog Archipelago (Seafarers)
6. The Twin Continents (3–6P)
7. The Uncharted Sea (Explorers & Pirates)
8. Nile & Northern Frontier (Historical Pack)
9. New Energies Peninsula (New Energies)

## Quick Start

```bash
npm install
npm test        # Run full Vitest suite (core rules, all expansions, 11 headless bot simulations, Socket.IO multiplayer)
npm run build   # Compile shared, build client/dist, compile server
npm start       # Launch production Express + Socket.IO server on http://localhost:3000
```

For hot-reload development:
```bash
npm run dev
```

## Deploy to Render (One-Click Blueprint)
This repository includes a production-ready [`render.yaml`](./render.yaml):
1. Push this repository to GitHub.
2. In the Render Dashboard, click **New → Blueprint** and select this repository.
3. Render automatically runs `npm install && npm run build`, starts `npm start`, binds `process.env.PORT`, and monitors `/healthz`.
