# Electron Desktop App

Tento projekt je možné zabaliť ako desktopovú aplikáciu pre Windows pomocou **Electron** a **electron-builder**.

## Štruktúra

Projekt používa **npm workspaces** a **two-package structure**:

- `client/` – Vite React frontend
- `server/` – Express backend
- `app/` – Electron aplikácia (main process, preload, splash, electron-builder config)
- `package.json` (root) – workspace root so spoločnými build skriptami

Súbory v `app/`:

- `main.js` – hlavný Electron proces, spúšťa Express backend a načíta frontend
- `preload.js` – bezpečný preload skript pre renderer
- `config.js` – zdieľaná konfigurácia backend URL
- `splash.html` – splash obrazovka
- `package.json` – produkčné závislosti pre electron-builder

## Inštalácia závislostí

```bash
npm install
```

Tento príkaz nainštaluje závislosti pre všetky workspaces (`client`, `server`, `app`). Server deps sú definované iba v `server/package.json` a `app/package.json` (pre electron-builder). npm workspaces zabezpečí, že sa nainštaluje jedna spoločná verzia.

## Vývoj

Spustí sa Vite dev server a Electron okno. Backend sa spustí automaticky vo vnútri Electronu:

```bash
npm run dev
```

Pre samostatný backend (napr. pri ladení API):

```bash
npm run dev:backend
```

## Build

### Všetky platformy

```bash
npm run dist
```

### Iba Windows (.exe inštalátor)

```bash
npm run dist:win
```

Výsledný inštalátor nájdeš v priečinku `dist-electron/`.

## Dôležité poznámky

- **Databáza**: V produkčnej vercii sa databáza ukladá do používateľského profilu (`%APPDATA%/Trading Tracker/trading.db`), nie do inštalačného adresára.
- **Backend port**: V produkcii aplikácia komunikuje so vzdialeným backendom na `http://16.171.63.109:3001`. Pre lokálny vývoj je možné prepnúť na lokálny server nastavením premennej prostredia `BACKEND_URL=http://localhost:3001`. Port je možné zmeniť cez premennú prostredia `PORT`.
- **Frontend API**: V produkcii frontend komunikuje s backendom cez `http://16.171.63.109:3001/api`. V development režime sa používa Vite proxy, ktorá presmerúva `/api` požiadavky na `http://16.171.63.109:3001` (alebo na lokálny server ak je nastavený `BACKEND_URL`).

## npm Workspaces

Projekt používa npm workspaces (`client`, `server`, `app`). Pre spustenie skriptu konkrétneho workspace použi:

```bash
npm run <script> -w client
npm run <script> -w server
npm run <script> -w app
```

### Prečo má `app/package.json` vlastné závislosti

`electron-builder` balí aplikáciu podľa `app/package.json`. Preto `app/package.json` obsahuje produkčné závislosti serveru (`better-sqlite3`, `express`, ...), ktoré sa dostanú do výsledného inštalátora. Tým sa vyhnieme duplicitnému zápisu v root `package.json`.

## Problémy so sťahovaním Electron binárok

Ak sa `npm install` zasekne pri sťahovaní Electron binárok (najčastejšie za firewallem), pridaj do projektu `.npmrc`:

```
electron_mirror=https://npmmirror.com/mirrors/electron/
```

Alebo nastav premennú prostredia pred inštaláciou:

```bash
# Windows PowerShell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install
```
