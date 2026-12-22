#!/usr/bin/env bash
# =============================================================================
#  📓 BulletJournal Life-OS – Proxmox VE One-Liner Installer
#  https://github.com/HatchetMan111/BulletJournal
#
#  Erstellt einen unprivilegierten Debian-LXC-Container und installiert darin
#  BulletJournal (FastAPI-Backend + React/Vite-Frontend, PWA, optional Ollama)
#  als systemd-Dienst unter einem eigenen Systembenutzer.
#
#  Installation (auf dem Proxmox-Host, als root):
#    bash -c "$(curl -fsSL https://raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh)"
#
#  Mit Optionen (hinter dem schließenden Anführungszeichen):
#    ... " -- --non-interactive --id 250 --disk 4 --pw "mein-passwort"
#    ... " -- --update --id 250
#    ... " -- --debug
#
#  Vollständige Hilfe: ... " -- --help
# =============================================================================

set -Eeuo pipefail

# ── App-Konstanten ──────────────────────────────────────────────────────────
INSTALLER_VERSION="2.1.1"
APP_NAME="BulletJournal Life-OS"
APP_SLUG="bulletjournal"
APP_PORT="8000"
APP_USER="bulletjournal"
REPO_URL="https://github.com/HatchetMan111/BulletJournal.git"
REPO_BRANCH="main"
INSTALL_DIR="/opt/${APP_SLUG}"
SERVICE_NAME="${APP_SLUG}"

# ── Defaults (per Umgebungsvariable oder Option überschreibbar) ─────────────
DEFAULT_CPU=2
DEFAULT_RAM=2048               # MB
DEFAULT_DISK=4                 # GB – Python-venv + Node-Build passen bequem
DEFAULT_BRIDGE="vmbr0"
DEFAULT_OS="debian"
DEFAULT_OS_MAJOR="13"          # Fallback auf 12, falls 13 nicht verfügbar

CTID="${CTID:-}"
CPU="${CPU:-$DEFAULT_CPU}"
RAM="${RAM:-$DEFAULT_RAM}"
DISK="${DISK:-$DEFAULT_DISK}"
UNPRIV="${UNPRIV:-1}"
BRIDGE="${BRIDGE:-$DEFAULT_BRIDGE}"
STATIC_IP="${STATIC_IP:-}"     # z. B. 192.168.1.50/24, leer = DHCP
GATEWAY="${GATEWAY:-}"         # z. B. 192.168.1.1
CT_PASSWORD="${CT_PASSWORD:-}" # Root-Passwort im Container (optional)
APP_PW="${APP_PASSWORD:-${BULLETJOURNAL_PASSWORD:-}}"
CLEAR_PW=0
STORAGE="${STORAGE:-}"
TEMPLATE_VOLID=""
CT_IP=""
NON_INTERACTIVE=0
ACTION="install"
CURRENT_STAGE="Initialisierung"
IS_UPDATE=0

# ── Ausgabe ─────────────────────────────────────────────────────────────────
if [[ -t 1 ]]; then
  GN=$'\033[1;32m'; YW=$'\033[1;33m'; RD=$'\033[1;31m'
  BL=$'\033[1;34m'; CL=$'\033[0m'
else
  GN=""; YW=""; RD=""; BL=""; CL=""
fi
msg_info() { printf '%s[INFO]%s %s\n' "$BL" "$CL" "$*"; }
msg_ok()   { printf '%s[ OK ]%s %s\n' "$GN" "$CL" "$*"; }
msg_warn() { printf '%s[WARN]%s %s\n' "$YW" "$CL" "$*"; }
msg_err()  { printf '%s[FAIL]%s %s\n' "$RD" "$CL" "$*" >&2; }

# Vollständige Fehlerkette inkl. Service-Logs statt nur der letzten Zeile.
on_error() {
  local exit_code=$1 line=$2 cmd=$3
  set +e
  {
    printf '\n==================== FEHLER ====================\n'
    printf 'Exit-Code : %s\n' "$exit_code"
    printf 'Zeile     : %s\n' "$line"
    printf 'Befehl    : %s\n' "$cmd"
    printf 'Phase     : %s\n' "$CURRENT_STAGE"
    printf 'CTID      : %s\n' "${CTID:-<noch nicht gesetzt>}"
    printf '================================================\n'
  } >&2
  if [[ -n "${CTID:-}" ]] && pct status "$CTID" >/dev/null 2>&1; then
    printf '\n---- systemctl status %s ----\n' "$SERVICE_NAME" >&2
    pct exec "$CTID" -- systemctl status "$SERVICE_NAME" --no-pager -l 2>&1 | tail -n 30 >&2
    printf '\n---- journalctl -u %s (letzte 60) ----\n' "$SERVICE_NAME" >&2
    pct exec "$CTID" -- journalctl -u "$SERVICE_NAME" -n 60 --no-pager 2>&1 >&2
  fi
  printf '\nFür den vollen Trace erneut mit --debug starten.\n' >&2
}
trap 'on_error "$?" "$LINENO" "$BASH_COMMAND"' ERR

usage() {
  cat <<EOF
${APP_NAME} – Proxmox VE Installer (v${INSTALLER_VERSION})

  bash install.sh [Optionen]

Optionen:
  --update             Vorhandene Installation aktualisieren (Daten bleiben erhalten)
  --status             Zustand, IP, Service und HTTP der Installation prüfen
  --id N               Container-ID (Default: nächste freie ID)
  --pw PASSWORT        Passwortschutz der Web-App setzen (leer = kein Login)
  --no-pw              Passwortschutz entfernen (nur bei --update sinnvoll)
  --cores N            vCPU-Kerne (Default: ${DEFAULT_CPU})
  --memory MB          RAM in MB (Default: ${DEFAULT_RAM})
  --disk GB            Disk in GB (Default: ${DEFAULT_DISK})
  --storage NAME       Storage für rootfs (Default: automatisch, Thin-Pool nur mit Reserve)
  --ip CIDR            Statische IP inkl. Maske, z. B. 192.168.1.50/24 (Default: DHCP)
  --gateway IP         Gateway (nur mit --ip)
  --bridge NAME        Netzwerk-Bridge (Default: ${DEFAULT_BRIDGE})
  --root-pw PASSWORT   Root-Passwort im Container (Default: generiert)
  --non-interactive    Keine Rückfragen, Defaults + Umgebungsvariablen verwenden
  --debug              Bash-Trace (set -x) für vollständige Fehlersuche
  -h, --help           Diese Hilfe

Umgebungsvariablen: CTID CPU RAM DISK UNPRIV BRIDGE STATIC_IP GATEWAY
                    STORAGE APP_PASSWORD BULLETJOURNAL_PASSWORD CT_PASSWORD
EOF
}

# ── Argumente ───────────────────────────────────────────────────────────────
while (($#)); do
  case "$1" in
    --update)          ACTION="update" ;;
    --status)          ACTION="status" ;;
    --debug|-x)        set -x ;;
    --non-interactive) NON_INTERACTIVE=1 ;;
    --id)              shift; CTID="${1:-}" ;;
    --pw|--app-password) shift; APP_PW="${1:-}" ;;
    --no-pw)           CLEAR_PW=1; APP_PW="" ;;
    --cores)           shift; CPU="${1:-}" ;;
    --memory|--ram)    shift; RAM="${1:-}" ;;
    --disk)            shift; DISK="${1:-}" ;;
    --storage)         shift; STORAGE="${1:-}" ;;
    --ip)              shift; STATIC_IP="${1:-}" ;;
    --gateway)         shift; GATEWAY="${1:-}" ;;
    --bridge)          shift; BRIDGE="${1:-}" ;;
    --root-pw)         shift; CT_PASSWORD="${1:-}" ;;
    -h|--help)         usage; exit 0 ;;
    *)                 msg_err "Unbekannte Option: $1"; usage; exit 1 ;;
  esac
  shift
done

require_root() {
  [[ ${EUID:-$(id -u)} -eq 0 ]] || {
    msg_err "Bitte als root ausführen (Proxmox-Shell oder sudo -i)."
    exit 1
  }
  command -v pct >/dev/null || {
    msg_err "pct nicht gefunden – läuft das auf einem Proxmox-VE-Host?"
    exit 1
  }
  command -v pvesm >/dev/null || {
    msg_err "pvesm nicht gefunden – ist das ein vollständiger Proxmox-VE-Host?"
    exit 1
  }
}

validate_numbers() {
  [[ "$CPU" =~ ^[0-9]+$ ]] && ((CPU >= 1 && CPU <= 64)) || die "Ungültige CPU-Anzahl: $CPU"
  [[ "$RAM" =~ ^[0-9]+$ ]] && ((RAM >= 256)) || die "Ungültiger RAM-Wert (MB): $RAM"
  [[ "$DISK" =~ ^[0-9]+$ ]] && ((DISK >= 2)) || die "Ungültige Disk-Größe (GB): $DISK"
}

die() {
  msg_err "$1"
  exit 1
}

# ── Interaktion ─────────────────────────────────────────────────────────────
ask() { # <prompt> <default> <zielvariable>
  local prompt=$1 default=$2 __var=$3 answer=""
  if ((NON_INTERACTIVE)); then
    printf -v "$__var" '%s' "$default"
    return
  fi
  if [[ -n "$default" ]]; then
    read -erp "${prompt} [${default}]: " answer
  else
    read -erp "${prompt}: " answer
  fi
  printf -v "$__var" '%s' "${answer:-$default}"
}

ask_yes_no() { # <prompt> <default: y|n>
  local prompt=$1 default=${2:-n} answer=""
  if ((NON_INTERACTIVE)); then
    [[ "$default" == "y" ]]
    return
  fi
  read -r -p "${prompt} [j/N]: " answer
  answer=${answer:-$default}
  [[ "$answer" =~ ^[jJyY]$ ]]
}

# ── Validierung / IDs ───────────────────────────────────────────────────────
next_free_id() {
  local id
  id=$(pvesh get /cluster/nextid --output-format json 2>/dev/null | tr -d '"' || true)
  [[ "$id" =~ ^[0-9]+$ ]] || id=100
  while pct status "$id" &>/dev/null || qm status "$id" &>/dev/null; do
    ((id++))
  done
  printf '%s\n' "$id"
}

validate_ctid() {
  local id=$1
  [[ "$id" =~ ^[0-9]+$ ]] || { msg_err "CTID muss numerisch sein."; return 1; }
  ((id >= 100 && id <= 999999999)) || {
    msg_err "CTID muss zwischen 100 und 999999999 liegen."
    return 1
  }
  if pct status "$id" &>/dev/null || qm status "$id" &>/dev/null; then
    msg_err "ID $id ist bereits belegt (CT oder VM)."
    return 1
  fi
  return 0
}

find_existing_ctid() {
  pct list 2>/dev/null | awk -v h="$APP_SLUG" 'NR>1 && $NF==h {print $1}'
}

# ── Storage: Thin-Pools zuerst, aber nur mit Reserve ────────────────────────
select_storage() {
  if [[ -n "$STORAGE" ]]; then
    pvesm status --content rootdir 2>/dev/null | awk 'NR>1 {print $1}' \
      | grep -qx "$STORAGE" || {
        msg_err "Storage '$STORAGE' existiert nicht oder unterstützt kein rootdir."
        exit 1
      }
    msg_warn "Storage '${STORAGE}' explizit vorgegeben – Platz/Reserve selbst geprüft?"
    return
  fi

  # pvesm status: Name Type Status Total Used Available %. PVE 9 druckt KiB
  # (Header enthält "KiB"), ältere Versionen Bytes – der Header verrät die Einheit.
  local -a rows=()
  mapfile -t rows < <(pvesm status --content rootdir 2>/dev/null | LC_ALL=C awk '
    NR==1 { kib = ($0 ~ /KiB/) ? 1 : 0; next }
    $3 != "active" { next }
    {
      total = $4
      avail = $(NF-1)
      div = kib ? 1048576 : 1073741824
      printf "%s %s %.1f %.1f\n", $1, $2, total / div, avail / div
    }')

  local thin_pick="" thin_avail="" other_pick="" other_avail=""
  local relax_pick="" relax_avail="" relax_left=""
  local row name type total_gb avail_gb reserve_gb fits left
  for row in "${rows[@]}"; do
    read -r name type total_gb avail_gb <<< "$row"
    case "$type" in
      lvmthin|zfspool|btrfs)
        # Thin-Pool bevorzugt: nach der Disk mind. 25 % (min. 5 GB) frei.
        reserve_gb=$(LC_ALL=C awk -v t="$total_gb" 'BEGIN { r = t + 0; r = r * 0.25; if (r < 5) r = 5; printf "%.1f", r }')
        fits=$(LC_ALL=C awk -v a="$avail_gb" -v d="$DISK" -v r="$reserve_gb" \
          'BEGIN { a += 0; d += 0; r += 0; print (a - d >= r) ? "1" : "0" }')
        if ((fits)); then
          [[ -z "$thin_pick" ]] && { thin_pick="$name"; thin_avail="$avail_gb"; }
        else
          # Fallback: mindestens 5 GB müssen nach der Disk frei bleiben.
          left=$(LC_ALL=C awk -v a="$avail_gb" -v d="$DISK" 'BEGIN { printf "%.1f", a - d }')
          fits=$(LC_ALL=C awk -v l="$left" 'BEGIN { print (l + 0 >= 5) ? "1" : "0" }')
          ((fits)) && [[ -z "$relax_pick" ]] && { relax_pick="$name"; relax_avail="$avail_gb"; relax_left="$left"; }
        fi
        ;;
      dir|lvm)
        # Andere Storages: Disk + 5 GB Puffer, damit der Host nicht vollläuft.
        fits=$(LC_ALL=C awk -v a="$avail_gb" -v d="$DISK" 'BEGIN { a += 0; d += 0; print (a - d >= 5) ? "1" : "0" }')
        ((fits)) && [[ -z "$other_pick" ]] && { other_pick="$name"; other_avail="$avail_gb"; }
        ;;
    esac
  done

  if [[ -n "$thin_pick" ]]; then
    STORAGE="$thin_pick"
    msg_info "Storage automatisch gewählt: ${STORAGE} (Thin-Pool, ${thin_avail} GB frei)"
  elif [[ -n "$other_pick" ]]; then
    STORAGE="$other_pick"
    msg_info "Storage automatisch gewählt: ${STORAGE} (${other_avail} GB frei, inkl. 5 GB Puffer)"
  elif [[ -n "$relax_pick" ]]; then
    STORAGE="$relax_pick"
    msg_warn "Thin-Pool-Reserve von 25 % nicht erreichbar – wähle ${STORAGE} (${relax_avail} GB frei, nach der Disk bleiben ${relax_left} GB)."
  else
    msg_err "Kein Storage hat genug freien Platz für ${DISK} GB (inkl. mind. 5 GB Reserve)."
    pvesm status --content rootdir 2>/dev/null | sed 's/^/    /' >&2 || true
    msg_info "Aufräumen, kleineres --disk wählen oder STORAGE explizit setzen."
    exit 1
  fi
}

# ── Template ────────────────────────────────────────────────────────────────
select_template() {
  CURRENT_STAGE="Template"
  local arch ver existing tpl
  arch=$(dpkg --print-architecture 2>/dev/null || echo amd64)
  msg_info "Suche Debian-Template (${arch})"

  for ver in "$DEFAULT_OS_MAJOR" 12; do
    existing=$(pveam list local 2>/dev/null | awk '{print $1}' \
      | grep -E "vztmpl/${DEFAULT_OS}-${ver}-standard_.*_${arch}\.tar\.(zst|gz)$" \
      | sort -V | tail -n1 || true)
    if [[ -n "$existing" ]]; then
      TEMPLATE_VOLID="$existing"
      break
    fi
    pveam update >/dev/null 2>&1 || true
    tpl=$(pveam available --section system 2>/dev/null | awk '{print $2}' \
      | grep -E "^${DEFAULT_OS}-${ver}-standard_.*_${arch}\.tar\.(zst|gz)$" \
      | sort -V | tail -n1 || true)
    if [[ -n "$tpl" ]]; then
      msg_info "Lade Template ${tpl}"
      pveam download local "$tpl" >/dev/null 2>&1 || true
      existing=$(pveam list local 2>/dev/null | awk '{print $1}' | grep -F "/$tpl" | head -n1 || true)
      if [[ -n "$existing" ]]; then
        TEMPLATE_VOLID="$existing"
        break
      fi
    fi
  done

  [[ -n "$TEMPLATE_VOLID" ]] || {
    msg_err "Kein Debian-Template (${DEFAULT_OS_MAJOR}/12, ${arch}) in 'local' verfügbar."
    exit 1
  }
  msg_ok "Template: ${TEMPLATE_VOLID}"
}

# ── Container ───────────────────────────────────────────────────────────────
create_container() {
  CURRENT_STAGE="Container-Erstellung"
  local net="name=eth0,bridge=${BRIDGE}"
  if [[ -n "$STATIC_IP" ]]; then
    net+=",ip=${STATIC_IP}"
    [[ -n "$GATEWAY" ]] && net+=",gw=${GATEWAY}"
  else
    net+=",ip=dhcp"
  fi
  net+=",firewall=1"

  local -a args=(
    "$CTID" "$TEMPLATE_VOLID"
    --hostname "$APP_SLUG"
    --cores "$CPU"
    --memory "$RAM"
    --swap "$RAM"
    --rootfs "${STORAGE}:${DISK}"
    --net0 "$net"
    --ostype debian
    --unprivileged "$UNPRIV"
    --features "nesting=1,keyctl=1"
    --onboot 1
    --start 1
    --description "${APP_NAME} – https://github.com/HatchetMan111/BulletJournal"
  )
  [[ -n "$CT_PASSWORD" ]] && args+=(--password "$CT_PASSWORD")

  msg_info "Erstelle Container ${CTID}: ${CPU} vCPU, ${RAM} MB RAM, ${DISK} GB Disk, ${STORAGE}"
  pct create "${args[@]}"
  msg_ok "Container ${CTID} erstellt und gestartet"
}

wait_for_container() {
  CURRENT_STAGE="Container-Start"
  local i
  if ! pct status "$CTID" 2>/dev/null | grep -q running; then
    msg_info "Starte Container ${CTID}"
    pct start "$CTID" || true
  fi
  for ((i = 1; i <= 60; i++)); do
    pct status "$CTID" 2>/dev/null | grep -q running && break
    sleep 1
  done
  pct status "$CTID" 2>/dev/null | grep -q running || {
    msg_err "Container ${CTID} läuft nach 60 s nicht."
    exit 1
  }

  for ((i = 1; i <= 90; i++)); do
    CT_IP=$(pct exec "$CTID" -- ip -4 -o addr show dev eth0 2>/dev/null \
      | awk '{print $4}' | cut -d/ -f1 | head -n1 || true)
    [[ -n "$CT_IP" ]] && break
    sleep 1
  done
  [[ -n "$CT_IP" ]] || {
    msg_err "Container ${CTID} hat keine IPv4-Adresse erhalten."
    pct exec "$CTID" -- ip addr || true
    exit 1
  }

  # Auf DNS/Internet warten, damit apt und git zuverlässig laufen.
  local net_ok=""
  for ((i = 1; i <= 60; i++)); do
    if pct exec "$CTID" -- getent hosts github.com >/dev/null 2>&1; then
      net_ok=1
      break
    fi
    sleep 2
  done
  [[ -n "$net_ok" ]] || {
    msg_err "Netzwerk/DNS im Container nach 120 s nicht bereit (DHCP/DNS prüfen)."
    exit 1
  }
  msg_ok "Container-IP: ${CT_IP} (Netzwerk bereit)"
}

# ── App-Installation ────────────────────────────────────────────────────────
install_app() {
  CURRENT_STAGE="Basis-Pakete"
  msg_info "Installiere Basis-Pakete im Container (Python 3, Node.js, git, curl – kann einige Minuten dauern)"
  pct exec "$CTID" -- bash <<'BJ_SETUP'
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive LC_ALL=C LANG=C
ok=0
for i in 1 2 3; do
  if apt-get -o APT::Sandbox::User=root update -qq; then ok=1; break; fi
  echo "apt-get update fehlgeschlagen – Versuch ${i}/3, neuer Versuch in 3 s …" >&2
  sleep 3
done
[[ "$ok" == 1 ]] || { echo "apt-get update endgültig fehlgeschlagen" >&2; exit 1; }
apt-get -o APT::Sandbox::User=root install -y -qq \
  -o Dpkg::Options::=--force-confnew \
  curl git ca-certificates python3 python3-venv python3-pip nodejs npm >/dev/null
node --version
apt-get clean
rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*.deb
BJ_SETUP
  msg_ok "Basis-Pakete installiert"

  CURRENT_STAGE="Quellcode"
  msg_info "Lade BulletJournal aus GitHub (${REPO_BRANCH})"
  pct exec "$CTID" -- env INSTALL_DIR="$INSTALL_DIR" REPO_URL="$REPO_URL" REPO_BRANCH="$REPO_BRANCH" IS_UPDATE="$IS_UPDATE" bash <<'BJ_SETUP'
set -Eeuo pipefail
export LC_ALL=C LANG=C
BACKUP=""
if [[ "$IS_UPDATE" == "1" && -d "$INSTALL_DIR/data" ]]; then
  BACKUP="$(mktemp -d /tmp/bj-data.XXXXXX)"
  cp -a "$INSTALL_DIR/data/." "$BACKUP/"
fi
rm -rf "${INSTALL_DIR}.new"
git clone --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" "${INSTALL_DIR}.new" >/dev/null
rm -rf "${INSTALL_DIR}.new/.git"
rm -f "${INSTALL_DIR}.new/bulletjournal-dashboard-upgrade.patch"
mkdir -p "${INSTALL_DIR}.new/data"
if [[ -n "$BACKUP" ]]; then
  cp -a "$BACKUP/." "${INSTALL_DIR}.new/data/"
  rm -rf "$BACKUP"
fi
rm -rf "$INSTALL_DIR"
mv "${INSTALL_DIR}.new" "$INSTALL_DIR"
BJ_SETUP
  msg_ok "Quellcode nach ${INSTALL_DIR} geladen"

  CURRENT_STAGE="Python-Umgebung"
  msg_info "Installiere Python-Pakete in venv (FastAPI, Uvicorn, SQLAlchemy, httpx, pydantic)"
  pct exec "$CTID" -- env INSTALL_DIR="$INSTALL_DIR" bash <<'BJ_SETUP'
set -Eeuo pipefail
export LC_ALL=C LANG=C
python3 -m venv "$INSTALL_DIR/venv"
"$INSTALL_DIR/venv/bin/pip" install --quiet --upgrade pip
"$INSTALL_DIR/venv/bin/pip" install --quiet -r "$INSTALL_DIR/requirements.txt"
"$INSTALL_DIR/venv/bin/pip" cache purge --quiet >/dev/null 2>&1 || true
rm -rf /root/.cache/pip
BJ_SETUP
  msg_ok "Python-Pakete installiert"

  CURRENT_STAGE="Frontend-Build"
  msg_info "Baue Frontend (Vite/React → statische Dateien)"
  pct exec "$CTID" -- env INSTALL_DIR="$INSTALL_DIR" bash <<'BJ_SETUP'
set -Eeuo pipefail
export LC_ALL=C LANG=C
cd "$INSTALL_DIR/frontend"
if ! npm ci --no-audit --no-fund >/dev/null 2>&1; then
  npm install --no-audit --no-fund >/dev/null 2>&1
fi
npm run build
test -f dist/index.html
# Build-Caches entfernen, damit die Container-Disk klein bleibt
npm cache clean --force >/dev/null 2>&1 || true
rm -rf /root/.npm /tmp/vite-* 2>/dev/null || true
BJ_SETUP
  msg_ok "Frontend gebaut"
}

configure_password() {
  CURRENT_STAGE="Passwortschutz"
  pct exec "$CTID" -- bash -c "mkdir -p '${INSTALL_DIR}/data'"
  if [[ -n "$APP_PW" ]]; then
    printf '%s' "$APP_PW" | pct exec "$CTID" -- bash -c "umask 077; cat > '${INSTALL_DIR}/data/app.password'"
    msg_info "App-Passwortschutz aktiviert"
  else
    pct exec "$CTID" -- rm -f "${INSTALL_DIR}/data/app.password"
    msg_info "Kein App-Passwort gesetzt (Zugriff ohne Login im LAN)"
  fi
}

setup_service() {
  CURRENT_STAGE="systemd-Service"
  msg_info "Richte Systembenutzer und systemd-Dienst ${SERVICE_NAME}.service ein"
  pct exec "$CTID" -- env APP_NAME="$APP_NAME" APP_SLUG="$APP_SLUG" APP_USER="$APP_USER" INSTALL_DIR="$INSTALL_DIR" APP_PORT="$APP_PORT" SERVICE_NAME="$SERVICE_NAME" bash <<'BJ_SETUP'
set -Eeuo pipefail
export LC_ALL=C LANG=C
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$INSTALL_DIR" --shell /usr/sbin/nologin "$APP_USER"
fi
mkdir -p "$INSTALL_DIR/data"
chown -R "$APP_USER:$APP_USER" "$INSTALL_DIR"
chmod 750 "$INSTALL_DIR/data"
if [[ -f "$INSTALL_DIR/data/app.password" ]]; then
  chown "$APP_USER:$APP_USER" "$INSTALL_DIR/data/app.password"
  chmod 600 "$INSTALL_DIR/data/app.password"
fi

cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<SVCEOF
[Unit]
Description=${APP_NAME}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${INSTALL_DIR}
ExecStart=${INSTALL_DIR}/venv/bin/uvicorn main:app --host 0.0.0.0 --port ${APP_PORT}
Restart=always
RestartSec=5
Environment=PYTHONUNBUFFERED=1
Environment=BULLETJOURNAL_DATA_DIR=${INSTALL_DIR}/data
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=${INSTALL_DIR}/data

[Install]
WantedBy=multi-user.target
SVCEOF

systemctl daemon-reload
systemctl enable "$SERVICE_NAME" >/dev/null 2>&1
systemctl restart "$SERVICE_NAME"
BJ_SETUP
  msg_ok "Dienst eingerichtet und gestartet"
}

# ── Verifikation ────────────────────────────────────────────────────────────
verify() {
  CURRENT_STAGE="Verifikation"
  local ok=1 i code body

  for ((i = 1; i <= 30; i++)); do
    if pct exec "$CTID" -- systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
      break
    fi
    sleep 2
  done
  if pct exec "$CTID" -- systemctl is-active --quiet "$SERVICE_NAME"; then
    msg_ok "Service ${SERVICE_NAME} ist aktiv"
  else
    msg_err "Service ${SERVICE_NAME} ist NICHT aktiv"
    ok=0
  fi

  # Uvicorn braucht nach dem Start ggf. Zeit (Import unter Last) – daher pollen,
  # bis der Health-Endpunkt antwortet, statt einmalig zu fragen.
  local api_ready=0
  for ((i = 1; i <= 45; i++)); do
    if curl -fsS --max-time 5 "http://${CT_IP}:${APP_PORT}/api/health" >/dev/null 2>&1; then
      api_ready=1
      break
    fi
    sleep 2
  done
  if ((api_ready)); then
    msg_ok "API-Health: http://${CT_IP}:${APP_PORT}/api/health"
  else
    msg_err "API antwortet nicht auf http://${CT_IP}:${APP_PORT}/api/health (90 s gewartet)"
    ok=0
  fi

  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://${CT_IP}:${APP_PORT}/" || true)
  code="${code:-000}"
  if [[ "$code" == "200" ]]; then
    body=$(curl -fsS --max-time 10 "http://${CT_IP}:${APP_PORT}/" || true)
    if grep -q 'id="root"' <<<"$body"; then
      msg_ok "Frontend wird ausgeliefert (HTTP 200)"
      if [[ -n "$APP_PW" ]]; then
        msg_err "Passwortschutz ist aktiviert, aber / liefert 200 statt Login-Redirect!"
        ok=0
      fi
    else
      msg_err "Frontend liefert index.html ohne App-Gerüst."
      ok=0
    fi
    if [[ -z "$APP_PW" ]]; then
      local api_code
      api_code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://${CT_IP}:${APP_PORT}/api/daily/2000-01-01" || true)
      api_code="${api_code:-000}"
      [[ "$api_code" == "200" ]] || { msg_err "API nicht offen (HTTP $api_code) – unerwarteter Passwortschutz?"; ok=0; }
    fi
  elif [[ "$code" =~ ^(301|302|307|308)$ ]]; then
    if curl -fsSL --max-time 10 "http://${CT_IP}:${APP_PORT}/login" | grep -q 'Anmelden'; then
      msg_ok "Login-Seite wird ausgeliefert (HTTP $code → /login)"
      if [[ -n "$APP_PW" ]]; then
        local api_code
        api_code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://${CT_IP}:${APP_PORT}/api/daily/2000-01-01" || true)
        api_code="${api_code:-000}"
        [[ "$api_code" == "401" ]] || { msg_err "API erwartet 401 ohne Login, liefert aber HTTP $api_code"; ok=0; }
        msg_ok "Passwortschutz aktiv (API ohne Login: HTTP 401)"
      fi
    else
      msg_err "Login-Seite wird nicht korrekt ausgeliefert."
      ok=0
    fi
  else
    msg_err "Frontend antwortet nicht (HTTP $code)."
    ok=0
  fi

  if ((!ok)); then
    msg_info "---- Diagnose ----"
    pct exec "$CTID" -- systemctl status "$SERVICE_NAME" --no-pager -l 2>&1 | tail -n 30 || true
    pct exec "$CTID" -- journalctl -u "$SERVICE_NAME" -n 80 --no-pager 2>&1 || true
    msg_err "Installation unvollständig – siehe Ausgabe oben."
    exit 1
  fi
}

summary() {
  local verb="installiert"
  [[ "$IS_UPDATE" == "1" ]] && verb="aktualisiert"
  printf '\n'
  msg_ok "${APP_NAME} wurde erfolgreich ${verb}."
  printf '  URL        : %shttp://%s:%s%s\n' "$GN" "$CT_IP" "$APP_PORT" "$CL"
  printf '  Hostname   : %s\n' "$APP_SLUG"
  printf '  CTID       : %s\n' "$CTID"
  local storage_info="${STORAGE:-}"
  if [[ -z "$storage_info" ]]; then
    storage_info=$(pct config "$CTID" 2>/dev/null \
      | awk -F': ' '/^rootfs/ {split($2, a, ":"); print a[1]; exit}' || true)
  fi
  printf '  Ressourcen : %s vCPU, %s MB RAM, %s GB Disk' "$CPU" "$RAM" "$DISK"
  [[ -n "$storage_info" ]] && printf ' (%s)' "$storage_info"
  printf '\n'
  local mac
  mac=$(pct config "$CTID" 2>/dev/null | sed -n 's/.*hwaddr=\([^,]*\).*/\1/p' | head -n1 || true)
  if [[ -z "$STATIC_IP" && -n "$mac" ]]; then
    printf '  Netzwerk   : DHCP (MAC %s) – bei IP-Wechsel im Router reservieren oder --ip nutzen\n' "$mac"
  fi
  if [[ -n "$APP_PW" ]]; then
    printf '  App-Login  : %sPasswortschutz aktiv – Passwort: %s%s\n' "$YW" "$APP_PW" "$CL"
  else
    printf '  App-Login  : kein Passwortschutz gesetzt (optional mit --pw PASSWORT)\n'
  fi
  if [[ -n "$CT_PASSWORD" ]]; then
    printf '  CT-Root-PW : %s (nur für pct enter/SSH – danach ändern)\n' "$CT_PASSWORD"
  fi
  printf '  Daten      : %s/data (SQLite + app.password)\n' "$INSTALL_DIR"
  printf '  Logs       : pct exec %s -- journalctl -u %s -f\n' "$CTID" "$SERVICE_NAME"
  printf '  Status     : bash -c "$(curl -fsSL https://raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh)" -- --status --id %s\n' "$CTID"
  printf '  Update     : bash -c "$(curl -fsSL https://raw.githubusercontent.com/HatchetMan111/BulletJournal/main/install.sh)" -- --update --id %s\n' "$CTID"
  printf '  Konsole    : pct enter %s\n' "$CTID"
  printf '\n'
  printf '  %sWichtig:%s URL genau so öffnen: %shttp://%s:%s%s (http, nicht https).\n' "$YW" "$CL" "$GN" "$CT_IP" "$APP_PORT" "$CL"
  printf '  %sTipp – lokale KI (Ollama) im Container:%s\n' "$YW" "$CL"
  printf '    pct exec %s -- bash -c "curl -fsSL https://ollama.com/install.sh | sh && ollama pull llama3.2:3b"\n' "$CTID"
  printf '    Danach in der App unter Einstellungen aktivieren (URL http://127.0.0.1:11434).\n\n'
}

# ── Status ──────────────────────────────────────────────────────────────────
status_script() {
  CURRENT_STAGE="Status"
  local state ip svc code
  state=$(pct status "$CTID" 2>/dev/null | awk '{print $2}')
  pct config "$CTID" 2>/dev/null | grep -E '^(hostname|onboot|rootfs|net0):' | sed 's/^/  /' || true
  echo ""
  echo "  CTID    : $CTID ($state)"
  if [[ "$state" != "running" ]]; then
    msg_warn "Container läuft nicht. Starten mit: pct start $CTID"
    exit 1
  fi
  ip=$(pct exec "$CTID" -- hostname -I 2>/dev/null | awk '{print $1}' || true)
  svc=$(pct exec "$CTID" -- systemctl is-active "$SERVICE_NAME" 2>/dev/null || true)
  echo "  Service : ${svc:-unbekannt}"
  if [[ -z "$ip" ]]; then
    msg_err "Container hat keine IPv4-Adresse – Netzwerk/DHCP prüfen."
    exit 1
  fi
  echo "  IP      : $ip"
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://${ip}:${APP_PORT}/api/health" || true)
  echo "  HTTP    : ${code:-000} (http://${ip}:${APP_PORT}/api/health)"
  if [[ "$svc" == "active" && "$code" == "200" ]]; then
    msg_ok "BulletJournal läuft: http://${ip}:${APP_PORT}"
    return 0
  fi
  msg_warn "Dienst antwortet nicht wie erwartet – letzte Logzeilen:"
  pct exec "$CTID" -- systemctl status "$SERVICE_NAME" --no-pager -l 2>&1 | tail -n 15 || true
  pct exec "$CTID" -- journalctl -u "$SERVICE_NAME" -n 30 --no-pager 2>&1 || true
  exit 1
}

# ── Update ──────────────────────────────────────────────────────────────────
update_script() {
  CURRENT_STAGE="Update"
  IS_UPDATE=1
  pct status "$CTID" &>/dev/null || {
    msg_err "Container ${CTID} existiert nicht."
    exit 1
  }
  wait_for_container

  # Bestehendes App-Passwort übernehmen, sofern keins vorgegeben/entfernt wurde.
  if ((CLEAR_PW)); then
    APP_PW=""
  elif [[ -z "$APP_PW" ]]; then
    APP_PW=$(pct exec "$CTID" -- bash -c "cat '${INSTALL_DIR}/data/app.password' 2>/dev/null || true" | tr -d '\r\n' || true)
    if [[ -z "$APP_PW" ]]; then
      # Altinstallationen: Passwort stand in der systemd-Unit
      APP_PW=$(pct exec "$CTID" -- bash -c "sed -n 's/^Environment=BULLETJOURNAL_PASSWORD=//p' /etc/systemd/system/${SERVICE_NAME}.service 2>/dev/null | head -n1" | tr -d '\r\n' || true)
    fi
  fi
  if [[ -n "$APP_PW" ]]; then
    msg_info "Bestehender Passwortschutz bleibt erhalten"
  fi

  msg_info "Aktualisiere ${APP_NAME} aus ${REPO_URL} (${REPO_BRANCH}) – Daten bleiben erhalten"
  # Dienst vor dem Daten-Backup stoppen, damit SQLite/WAL konsistent kopiert wird.
  pct exec "$CTID" -- systemctl stop "$SERVICE_NAME" 2>/dev/null || true
  install_app
  configure_password
  setup_service
  verify
  msg_ok "Update abgeschlossen."
}

# ── Hauptablauf ─────────────────────────────────────────────────────────────
main() {
  require_root
  validate_numbers

  printf '\n%s%s – Proxmox VE Installer v%s%s\n\n' "$GN" "$APP_NAME" "$INSTALLER_VERSION" "$CL"

  if [[ "$ACTION" == "status" ]]; then
    if [[ -z "$CTID" ]]; then
      local status_found
      status_found=$(find_existing_ctid || true)
      if [[ -n "$status_found" ]]; then
        CTID=$(head -n1 <<<"$status_found")
      elif ((NON_INTERACTIVE)); then
        msg_err "Für --status muss --id / CTID gesetzt sein."
        exit 1
      else
        ask "Container-ID" "" CTID
      fi
    fi
    pct status "$CTID" &>/dev/null || die "Container ${CTID} existiert nicht."
    status_script
    exit 0
  fi

  if [[ "$ACTION" == "update" ]]; then
    if [[ -z "$CTID" ]]; then
      local found
      found=$(find_existing_ctid || true)
      if [[ "$(wc -l <<<"$found" | tr -d ' ')" == "1" && -n "$found" ]]; then
        CTID="$found"
        msg_info "Bestehenden Container automatisch erkannt: ${CTID}"
      elif ((NON_INTERACTIVE)); then
        msg_err "Für --update muss --id / CTID gesetzt sein."
        exit 1
      else
        ask "Container-ID der bestehenden Installation" "" CTID
      fi
    fi
    update_script
    summary
    exit 0
  fi

  if [[ -z "$CTID" ]]; then
    CTID=$(next_free_id)
  fi

  # Idempotenz: existierender Container → Update anbieten.
  if pct status "$CTID" &>/dev/null || qm status "$CTID" &>/dev/null; then
    if qm status "$CTID" &>/dev/null; then
      die "ID ${CTID} ist eine VM – bitte andere Container-ID wählen (--id)."
    fi
    msg_warn "Container ${CTID} existiert bereits."
    if ask_yes_no "Vorhandene Installation in ${CTID} aktualisieren?" y; then
      update_script
      summary
      exit 0
    fi
    msg_info "Kein Update gewünscht – beende."
    exit 0
  fi

  if ((!NON_INTERACTIVE)); then
    local input answer
    ask "Container-ID" "$CTID" input
    while ! validate_ctid "$input"; do
      ask "Container-ID" "$CTID" input
    done
    CTID="$input"

    ask "CPU-Kerne" "$CPU" CPU
    ask "RAM in MB" "$RAM" RAM
    ask "Disk in GB" "$DISK" DISK

    if ask_yes_no "Unprivileged Container (empfohlen)?" y; then
      UNPRIV=1
    else
      UNPRIV=0
      msg_warn "Privileged Container: mehr Rechte im Host-Kernel. Nur wenn die App es zwingend braucht."
    fi
    validate_numbers

    ask "Statische IP (CIDR, leer = DHCP)" "$STATIC_IP" STATIC_IP
    if [[ -n "$STATIC_IP" ]]; then
      ask "Gateway" "$GATEWAY" GATEWAY
    fi
    if [[ -z "$CT_PASSWORD" ]]; then
      echo -ne "${YW}Root-Passwort für den Container (versteckt, leer = automatisch generieren): ${CL}"
      read -rs CT_PASSWORD
      echo ""
    fi
    if [[ -z "$CT_PASSWORD" ]]; then
      CT_PASSWORD=$(openssl rand -base64 12)
    fi
    if [[ -z "$APP_PW" ]]; then
      echo -ne "${YW}Optionales App-Passwort (Eingabe versteckt, leer = kein Login): ${CL}"
      read -rs APP_PW
      echo ""
    fi
  fi

  validate_ctid "$CTID" || exit 1
  select_storage
  select_template
  create_container
  wait_for_container
  install_app
  configure_password
  setup_service
  verify
  summary
}

main "$@"
