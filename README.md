# BulletJournal – Dein persönliches Life-OS

Eine selbstgehostete, datenschutzfreundliche Bullet-Journal-Anwendung mit lokaler KI-Unterstützung durch Ollama. Alle Daten bleiben auf deinem Rechner – keine Cloud, keine externen Fonts, kein Tracking.

![BulletJournal Life-OS – Vorschau der Heute-Ansicht mit Tages-Score, Top 3, Zielen, Daily Check, Stimmung und KI-Briefing](docs/preview.png)

---

## Installation (Proxmox VE)

**One-Liner – auf dem Proxmox-Host als root ausführen:**

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh)"
```

Das Script erstellt einen **unprivilegierten Debian-LXC-Container** und installiert darin:
- Python 3 + FastAPI-Backend in einem eigenen venv
- Node.js + Frontend-Build (Vite/React → statische Dateien, inkl. PWA-Service-Worker)
- Systembenutzer `bulletjournal` + systemd-Service `bulletjournal.service` (Autostart, `Restart=always`)
- SQLite-Datenbank unter `/opt/bulletjournal/data/`

**Optionen** (hinter dem schließenden Anführungszeichen mit `--` übergeben):

```bash
# Nicht-interaktiv mit eigener ID und App-Passwort
bash -c "$(curl -fsSL https://raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh)" \
  -- --non-interactive --id 250 --pw "mein-passwort"

# Vorhandene Installation aktualisieren (Daten bleiben erhalten)
bash -c "$(curl -fsSL https://raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh)" \
  -- --update --id 250
```

| Option | Bedeutung |
|---|---|
| `--update` | Bestehende Installation aktualisieren (Code + Abhängigkeiten neu, `/opt/bulletjournal/data` bleibt erhalten) |
| `--status` | Zustand, aktuelle IP, Service und HTTP-Check der Installation anzeigen (Diagnose bei „nicht erreichbar“) |
| `--id N` | Container-ID (Default: nächste freie ID) |
| `--pw PASSWORT` | App-Passwortschutz setzen (leer = kein Login) |
| `--no-pw` | Passwortschutz bei `--update` entfernen |
| `--cores N` / `--memory MB` / `--disk GB` | Ressourcen (Default: 2 vCPU / 2048 MB / 4 GB) |
| `--storage NAME` | Storage für rootfs (Default: automatisch – Thin-Pool nur mit Reserve, sonst `dir`) |
| `--ip CIDR` / `--gateway IP` | Statische IP statt DHCP |
| `--bridge NAME` | Netzwerk-Bridge (Default: `vmbr0`) |
| `--root-pw PASSWORT` | Root-Passwort im Container (Default: generiert) |
| `--non-interactive` | Keine Rückfragen (auch per Env: `CTID CPU RAM DISK STORAGE APP_PASSWORD …`) |
| `--debug` | Bash-Trace (`set -x`) |
| `--help` | Hilfe anzeigen |

**Nach der Installation:**
- URL: `http://<CT-IP>:8000`
- Optionaler Passwortschutz (Anmelde-Seite im Browser, Sitzung 30 Tage)
- Service: `pct exec <ID> -- systemctl status bulletjournal`
- Logs: `pct exec <ID> -- journalctl -u bulletjournal -f`
- Daten-Export: `http://<CT-IP>:8000/api/export` (JSON mit allen Tabellen)

**Ressourcen-Tabelle:**

| Lastprofil | vCPU | RAM | Disk |
|---|---|---|---|
| leicht (statisch, wenig Traffic) | 1 | 512–1024 MB | 4–8 GB |
| **BulletJournal (Default: Python + React-Build, Einzelnutzer)** | **2** | **2048 MB** | **4 GB** |
| build-/datenintensiv (viele Jahre Daten, Ollama im CT) | 2–4 | 4096 MB+ | 8 GB+ |

**Optional – Ollama für KI-Briefing im Container:**
```bash
pct exec <ID> -- bash -c "curl -fsSL https://ollama.com/install.sh | sh && ollama pull llama3.2:3b"
```
Danach in der App unter **Einstellungen** Ollama aktivieren (URL `http://127.0.0.1:11434`) und das Modell auswählen.

**Deinstallieren:**
```bash
pct stop <ID> && pct destroy <ID> --purge
```
Vorher ggf. Backup über `/api/export` oder `/opt/bulletjournal/data/bulletjournal.db` sichern.

---

## Features

### Tägliches Journaling
- **Mood-Tracking** (1–6 Emoji-Skala), **Tagesrating, Produktivität, Energie, Stress** (1–10), **Schlaf & Wasser** (Dezimal-Komma erlaubt: `7,5`)
- **Daily Check** mit sechs festen Gewohnheiten **plus eigenen Check-Punkten** (z. B. `🧘 Meditiert` – führendes Emoji wird als Icon erkannt)
- **Übersicht**-Seite: alle Felder eines beliebigen Tages auf einer Seite – mit Tages-Navigation (‹ ›) und Datumswahl

### Reflexion & Dankbarkeit
- Highlight, Erfolg, Arbeit, Lustiges, Gelernt, Dankbarkeit, Weisheit
- Zukunftsfeld: Was habe ich heute für mein zukünftiges Leben getan?
- **Morgen · Top 3**: abends die 3 wichtigsten Aufgaben planen – am nächsten Tag abhakbar in „Deine Top 3 heute“
- **Gestern im Rückblick**: Gesamtbilanz-Ring, Kennzahlen-Balken, Check-Zähler und Highlight

### Ziele, Projekte & Planung
- **Ziele** mit Horizont (1 Jahr / 5 Jahre / 10 Jahre), Lebensbereich, Fortschritt, Abschließen/Wiederöffnen und Löschen
- **Projekte** mit Status (Geplant / In Arbeit / Erledigt), nächster Aktion (inline editierbar) und **„Morgen Top 3“**-Übernahme
- **Kanban-Board**: Projekte & Ziele per Drag & Drop (mobil mit ‹ › Pfeilen) verschieben
- **Eisenhower-Matrix**: 4 Quadranten, Import bestehender Ziele/Projekte (ohne Duplikate)
- **Vision**: 10-Jahres-, 5-Jahres- und Jahresvision
- **Tages-Fortschritt**: Ziele/Projekte an einem Tag in Prozent bewegen – wird direkt ins Ziel/Projekt übernommen und tageweise protokolliert

### Auswertung & Trends
- **Auswertung** mit KPI-Karten (Trend vs. Vorperiode), Balkendiagramm nach Tag/Monat/Jahr (letzte 30 Tage / 12 Monate, horizontal scrollbar), sortierbarer Tabelle, Zieltreue der letzten 4 Wochen
- **Trends**: Liniendiagramm (30/90/180/365 Tage) für Stimmung, Rating, Produktivität, Energie, Stress, Schlaf, Wasser + 30-Tage-Basislinie + Gewohnheiten
- **Rückblick (Monat & Jahr)**: Kalender mit **✓ pro Check-Tag** (mind. 1 Daily-Check erledigt, Farbe = Anteil erledigter Checks inkl. eigener Punkte), Monats-/Jahres-Navigation, Jahres-Ansicht mit 12 Mini-Kalendern, **bester & aktueller Streak**, „Was du geschafft hast“-Summen (Laufen, Kraft, Lesen, Checks, Journal) und Highlights im Zeitraum; Tag antippen öffnet direkt den Tages-Editor

![Rückblick: Monatskalender mit Haken an Check-Tagen, Streaks und Erfolgs-Summen](docs/review.png)

### Journal
- Schnelleinträge mit Tag und Kategorie (Notiz, Idee, Erkenntnis, Dankbarkeit), Löschen einzelner Einträge

### KI-Briefing (Ollama lokal oder OpenRouter)
- **Tagesbriefing** direkt auf der Heute-Seite erzeugen – Anbieter umschaltbar: **Ollama** (lokal, keine Cloud) oder **OpenRouter** (API-Key)
- **OpenRouter**: API-Key wird nur lokal in SQLite gespeichert, in der UI maskiert (`…1234`) und nie im JSON-Export ausgegeben; Modellname frei eingebbar (z. B. `openai/gpt-4o-mini`, `anthropic/claude-3.5-haiku`, `google/gemini-2.0-flash-001`) mit Modellliste von OpenRouter, Modell-Test mit klaren Fehlermeldungen (401 Key ungültig, 402 Guthaben, 404 Modell, 429 Rate-Limit)
- **Ollama**: Modell-Auswahl aus den tatsächlich geladenen Modellen + Modell-Test
- Sensible Daten (z. B. Trading-Notizen) optional ausschließen
- Formuliert **Hypothesen statt Diagnosen**

### Daten, PWA & Mobil
- **JSON-Export** aller Tabellen (Tagesdaten, Ziele, Projekte, Visionen, Journal, Matrix, Checks, Fortschritt, Einstellungen – **ohne API-Keys**)
- **PWA** mit Manifest, Icons und Service Worker (Offline-Shell für Assets; API immer live)
- **Hash-Routing** (`#goals`, `#analytics` …): Reload und Browser-Zurück bleiben auf der Seite
- Mobile-optimiert: kein horizontales Scrollen (320–430 px getestet), 16-px-Eingaben gegen iOS-Zoom, Bottom-Navigation mit Safe-Area, „Mehr“-Sheet, Touch-Ziele ≥ 40 px
- **Automatische Schema-Migration** bei Updates (neue Spalten/Tabellen, SQLite mit WAL)

---

## Stack

| Komponente | Technologie |
|---|---|
| Backend | Python 3.11+ / FastAPI / SQLAlchemy / SQLite |
| Frontend | React 18 / JSX / Lucide Icons / Vite 5 |
| Styling | CSS mit Design-Tokens (kein Framework, keine externen Fonts) |
| KI | Ollama (optional, lokal) |

---

## Schnellstart (Entwicklung)

### 1. Backend starten

```bash
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Die API ist dann unter `http://localhost:8000` erreichbar. Mit `BULLETJOURNAL_DATA_DIR=/pfad` lässt sich der Datenordner umlenken, mit `BULLETJOURNAL_PASSWORD=...` der Passwortschutz aktivieren.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev        # Dev-Server auf http://localhost:5173 (Proxy /api -> :8000)
```

Produktions-Build:

```bash
cd frontend
npm run build      # erstellt frontend/dist/ – wird vom Backend ausgeliefert
```

### 3. Ollama (optional)

```bash
ollama pull llama3.2:3b
```

In den Einstellungen der App Ollama aktivieren und URL/Modell konfigurieren.

---

## API-Endpunkte

| Methode | Pfad | Beschreibung |
|---|---|---|
| `GET` | `/api/health` | Gesundheitscheck (+ `auth`-Flag) |
| `GET` | `/api/meta` | Lebensbereiche & heute |
| `GET` | `/api/dashboard` | Dashboard-Daten (heute, gestern, letzte 7 Tage, Check-Zähler) |
| `GET` | `/api/daily/{day}` | Tageseintrag lesen |
| `PUT` | `/api/daily` | Tageseintrag schreiben (Tag im Body) |
| `GET` | `/api/daily?days=90` | Letzte X Tage auflisten |
| `GET` | `/api/insights?days=30` | Statistiken & Trends |
| `GET/POST` | `/api/goals` | Ziele verwalten |
| `PUT/DELETE` | `/api/goals/{id}` | Ziel aktualisieren / löschen |
| `GET/POST` | `/api/projects` | Projekte verwalten |
| `PUT/DELETE` | `/api/projects/{id}` | Projekt aktualisieren / löschen |
| `GET/POST/PUT/DELETE` | `/api/matrix` | Eisenhower-Matrix (Q1–Q4) |
| `GET/PUT` | `/api/visions` | Visionen (10y/5y/1y) |
| `PUT` | `/api/checks/{day}` | Eigene Check-Punkte pro Tag abhaken |
| `GET/POST` | `/api/checks` | Eigene Check-Punkte auflisten / anlegen |
| `DELETE` | `/api/checks/{id}` | Eigenen Check-Punkt entfernen |
| `GET/PUT` | `/api/progress/{day}` | Tages-Fortschritt an Zielen/Projekten (%) |
| `GET/POST` | `/api/trackers` | Tracker verwalten |
| `GET/POST` | `/api/journal` | Journal-Einträge |
| `DELETE` | `/api/journal/{id}` | Journal-Eintrag löschen |
| `GET` | `/api/export` | Alle Daten als JSON exportieren (API-Keys redigiert) |
| `GET` | `/api/review?start=YYYY-MM-DD&end=YYYY-MM-DD` | Monats-/Jahres-Rückblick: Check-Tage pro Tag, Summen, Streaks, Highlights (max. 400 Tage) |
| `GET/PUT` | `/api/ollama/settings` | KI-Einstellungen: `provider` (`ollama`/`openrouter`), Ollama-URL/Modell, `openrouter_model`, API-Key (write-only, GET liefert nur `openrouter_key_set`/`_hint`), `clear_openrouter_key` |
| `GET` | `/api/ollama/models?provider=ollama\|openrouter` | Modelle des Anbieters (unerreichbar → leere Liste, `reachable: false`) |
| `POST` | `/api/ollama/check-model` | Modell-Test (nutzt den aktiven Anbieter) |
| `POST` | `/api/ollama/briefing/{day}` | KI-Tagesbriefing (Ollama lokal oder OpenRouter, je nach `provider`) |

---

## Datenmodell

### Lebensbereiche
- Körper & Gesundheit
- Mental & Emotionen
- Familie & Freunde
- Liebe & Intimität
- Sicherheit
- Arbeit & Business
- Lernen & Entwicklung
- Inspiration & Kreativität
- Umgebung & Lebensqualität
- Sinn, Werte & Vision

### Sicherheit
- Optionaler Passwortschutz (`BULLETJOURNAL_PASSWORD` oder `/opt/bulletjournal/data/app.password`, 600, Besitzer = Dienstuser)
- HMAC-signierte Session-Cookies (`HttpOnly`, `SameSite=Lax`)
- Dienst läuft als eigener Systembenutzer `bulletjournal` (nicht root), systemd-Härtung (`NoNewPrivileges`, `ProtectSystem=full`, `ProtectHome`, `PrivateTmp`)
- Standardmäßig keine Cloud-Abhängigkeiten, keine externen Schriftarten/CDNs
- **OpenRouter (optional):** Der API-Key liegt nur lokal in der SQLite-Datenbank (`settings`), wird nie über die API im Klartext zurückgegeben, nie im JSON-Export ausgegeben und nur an `openrouter.ai` (bzw. `OPENROUTER_BASE_URL`) gesendet, wenn du ein Briefing/Modell-Test auslöst. Für den OpenRouter-Betrieb werden die geladenen Tagesdaten (ohne sensible Felder, solange „Sensible Daten“ aus ist) an OpenRouter übermittelt.

---

## Stolpersteine (LXC)

- **Erster Build** dauert ein bis drei Minuten (Node.js + Vite-Build); das Script wartet auf Service und HTTP-Endpunkte.
- **Storage**: Thin-Pools (`local-lvm` & Co.) werden bevorzugt, wenn nach der Disk noch mind. 25 % (min. 5 GB) frei bleiben. Ist die 25-%-Reserve nicht erreichbar, aber es bleiben nach der Disk mind. 5 GB frei, wählt das Script den Thin-Pool mit Warnung; `dir`/`lvm` werden nur mit 5-GB-Puffer gewählt, damit der Host nicht vollläuft. Reicht nirgends genug Platz, bricht es vor `pct create` mit der `pvesm status`-Tabelle ab – `STORAGE=<name>` oder kleinere `--disk` helfen.
- **Template**: Das Script nutzt Debian 13 (Fallback 12) passend zur Host-Architektur aus `pveam available` bzw. `local`.
- **Passwortschutz**: Mit gesetztem App-Passwort liefert `/` einen 302 auf `/login` – das ist gewollt; `/api/health`, `/manifest.json`, `/sw.js`, Icons und die gebauten JS/CSS-Assets unter `/assets/` bleiben öffentlich (Verifikation/PWA), die API selbst nicht.
- **Ollama** ist nicht Teil der Grundinstallation (RAM!). Optional im Container nachinstallieren (siehe oben) oder auf einem anderen Host laufen lassen und die URL in den Einstellungen setzen.
- **Reboot-Hinweis**: Container startet dank `onboot: 1` automatisch; Service ist über systemd `enabled`.
- **Build-Caches**: Nach dem Frontend-/Python-Build werden apt-, pip- und npm-Caches im Container geleert, damit die Disk klein bleibt.

### Problem: URL „nicht erreichbar“?

1. **Port prüfen:** Die App läuft auf **`http://<IP>:8000`** – genau mit `:8000` und **`http://`** (nicht `https://`). `http://<IP>:800` ist ein Tippfehler und führt zu „nicht erreichbar“.
2. **Aktuelle IP prüfen** (der Container nutzt standardmäßig DHCP, die IP kann sich ändern):
   ```bash
   # Status + IP + Service + HTTP in einem Aufruf:
   bash -c "$(curl -fsSL https://raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh)" -- --status --id <ID>
   ```
   Oder manuell: `pct status <ID>` · `pct exec <ID> -- hostname -I` · `pct exec <ID> -- systemctl status bulletjournal`
3. **IP festnageln:** Im Router eine DHCP-Reservierung für die MAC des Containers setzen (das Install-Script zeigt die MAC in der Zusammenfassung) oder statisch installieren mit `--ip 192.168.x.y/24 --gateway 192.168.x.1`.
4. **Container starten:** `pct start <ID>` (Autostart ist aktiv, nach einem Host-Reboot sollte er von selbst laufen).
5. **Kein Zugriff aus dem WLAN?** Die IP `10.120.1.x` ist ggf. nur über das VPN/Proxmox-Netz erreichbar – vom selben Netz wie das Proxmox-GUI (`https://10.120.1.11:8006/`) testen.
6. **Service down?** `pct exec <ID> -- journalctl -u bulletjournal -n 50 --no-pager` zeigt die Ursache; `--update --id <ID>` installiert den aktuellen Stand neu und behält die Daten.

---

## Tests & Verifikation

**v2.1.0 – Rückblick & OpenRouter (2026-12-22, ProxSmartHome `10.120.1.11`, PVE 9.1.1, Installer v2.1.1 / Commit `ecec5d8`):**
- **Update CT 119** über den veröffentlichten One-Liner (`--update --id 119`, ohne `--pw`): erster Lauf deckte einen Verify-Race auf (uvicorn-Import dauerte unter Host-Last 52 s, einmaliger HTTP-Check war zu früh) → Installer v2.1.1 pollt API/HTTP bis 90 s; zweiter Lauf **Exit 0**, Passwort + Daten erhalten, `/api/health` = `200` (`version: 2.1.0`, `auth:true`)
- **`/api/review?start=2026-12-01&end=2026-12-31`** live: 31 Tage, Check-Tag `2026-12-21` mit ✓, `total_checks: 7`, Summen/Streaks korrekt
- **OpenRouter live vom CT:** `GET /api/ollama/models?provider=openrouter` → `reachable: true`, **488 Modelle**; Settings mit Test-Key → GET/PUT liefert nur `openrouter_key_set: true` + Hinweis `…9999` (Key nie im Klartext), `check-model` mit ungültigem Key → HTTP 401 sauber als `ok:false` gemeldet; danach Einstellungen zurückgesetzt (`provider: ollama`, Key gelöscht)
- **UI Live (Playwright mit Login):** Rückblick Monat (31 Zellen, ✓ am 21.12., 4 KPIs, Highlights) + Jahr (12 Mini-Monate), Klick auf Tag öffnet Tages-Modal; Einstellungen mit OpenRouter-Umschalter (Key-Feld `type=password`, Modellfeld + Datalist); **alle 12 Seiten + Rückblick-Jahr + Settings-OpenRouter bei 320/360/375/390/414/430 px → 0 Probleme**, keine Konsolenfehler
- **Reboot-Test nach Update** (`pct reboot 119`): Service `active`, `/` = `302`, `/api/health` = `200` (v2.1.0), Daten erhalten
- **Lokal:** 25 API-Checks (OpenRouter-Pfad gegen lokalen Mock inkl. Briefing, Modelltest, Key-Maskierung, Export-Redaktion; Review-Streaks/Totals/Validierung), 12 Regression-Checks (Ziele/Projekte/Journal/Matrix-CRUD, Daily-Konvertierung, Export), Playwright-E2E gegen Mock-OpenRouter (Briefing über UI → „MOCK-BRIEFING“, Modelltest ✓, Key-Platzhalter `gespeichert (…1234)`), Mobile-Check 0 Probleme

**v2.0.1 – Basis-Nachweis (2026-12-21, ProxSmartHome `10.120.1.11`, Commit `40ec28b`):**
- **Frischer Install** über den veröffentlichten One-Liner (`raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh`, Raw-URL HTTP 200, SHA-256 identisch mit lokal) mit `--non-interactive --pw …` → **Exit 0**
- CT **119** `bulletjournal` @ `10.120.1.232:8000`, Template `debian-13-standard_13.6-1_amd64.tar.zst`, 2 vCPU / 2048 MB / 4 GB Disk
- `pct config 119`: `hostname: bulletjournal`, `unprivileged: 1`, `onboot: 1`, `features: nesting=1,keyctl=1`, `net0` mit `firewall=1`
- systemd: `bulletjournal.service` **active**, `User=bulletjournal` (nicht root), Datenordner `750`, `app.password` `600 bulletjournal:bulletjournal`
- HTTP: `GET /` = `302 → /login` (Login-Seite enthält „Anmelden“), `GET /api/health` = `200` (`auth:true`, v2.0.1), `GET /api/daily/…` ohne Login = `401`, `/sw.js` = `200`, `/manifest.json` = `200`, `/icon-192.png` = `200`, `/api/export` = `200`, **`/assets/index-*.js` ohne Login = `200`** (seit v2.0.1 öffentlich, kein 302/Redirect-Cache mehr), Service-Worker-Cache `bj-shell-v3`
- **Reboot-Test** (`pct reboot 119`): Service sofort wieder `active`, IP unverändert `10.120.1.232`, `/` = `302`, `/api/health` = `200`, SQLite-Daten (Tageseintrag, Ziel, Check) erhalten
- **Update-Test** (derselbe veröffentlichte One-Liner mit `--update --id 119`, ohne `--pw`): **Exit 0**, „Bestehender Passwortschutz bleibt erhalten“, Passwortdatei + alle Daten erhalten (Tageseintrag, Ziel, Check), Service `active`, HTTP wieder grün, v2.0.1 ausgerollt
- **`--status`-Test** (veröffentlichter One-Liner `-- --status --id 119`): **Exit 0**; zeigt CT 119 `running`, Service `active`, IP `10.120.1.232`, HTTP `200` und `http://10.120.1.232:8000`
- **Frischer interaktiver Install genau wie beschrieben** (veröffentlichter One-Liner ohne Flags, alle Abfragen mit Enter = Defaults): **Exit 0**; Storage-Fallback wählte `local-lvm` (38,6 GB frei, nach 4 GB Disk blieben 34,6 GB → 25-%-Reserve nicht erreichbar, aber ≥ 5 GB frei, mit Warnung); CT 123 `bulletjournal` @ `10.120.1.136:8000`, `unprivileged: 1`, `onboot: 1`, `rootfs: local-lvm:vm-123-disk-0,size=4G`; kein App-Passwort → `/` = `200`, `/api/health` = `200` (`auth:false`, v2.0.1), Assets `200`, Playwright öffnet „Heute“ ohne Konsolenfehler; Disk-Auslastung nach Build **1,7 GB / 4 GB** (apt/pip/npm-Caches geleert); Test-CT 123 nach belegtem Nachweis entfernt
- **UI-Mobile-Check** (Playwright gegen den Live-CT): alle 11 Seiten + Tages-Modal bei 320/360/375/390/414/430 px → **0 Probleme** (kein horizontales Scrollen, keine Überläufer, alle Eingaben ≥ 16 px, `overflow-x: clip` + `overscroll-behavior-x: none`), keine Konsolenfehler; Desktop-Smoke (Login, Speichern, Hash-Routing) grün

Lokal geprüft (2026-12-21):
- `bash -n install.sh` und `shellcheck -S warning install.sh` → sauber
- `npm ci && npm run build` → erfolgreich
- Backend-API-Tests (35 Checks: Daily-Konvertierung, Validierung, Checks mit Emoji-Split, Ziele/Projekte/Journal/Matrix inkl. DELETE, Progress-Cascade, Export-Vollständigkeit, Ollama-URL-Validierung) → 35/35 grün
- Playwright-Desktop-Flow (Speichern, Hash-Routing, Ziel/Projekt/Journal/Matrix/Vision anlegen, Top-3-Übernahme, Modal/Escape, Trends/Auswertung) → grün
- Playwright-Mobile-Check über alle 11 Seiten + Modal + Mehr-Sheet bei 320/360/375/390/414/430 px → 0 Probleme
- Login-Seite (Passwortschutz) bei 320/390 px + Login-Flow → grün
- Auth-Assets-Test: mit Passwortschutz `/` = 302, `/assets/*` = 200, `/api/*` = 401; Service Worker cached nur echte JS/CSS/Bilder (v3)

---

## License

MIT
