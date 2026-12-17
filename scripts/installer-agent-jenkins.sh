#!/usr/bin/env bash
# Installe l'agent Jenkins Linux de Librix Mail sur un Ubuntu 26.04 : VM neuve
# ou poste de travail. Reprend docs/CI.md § 3 et docs/COMPILATION.md § 2.1.
# Peut être relancé : ce qui est déjà en place est gardé.
#
# Sous un utilisateur qui a sudo :
#   NODE_VERSION=26.13.0 AGENT_NAME=fab-pc POSTE_DE_TRAVAIL=1 scripts/installer-agent-jenkins.sh
#
# NODE_VERSION     : la version donnée par `node --version` sur fab-workstation (sans le « v »).
# AGENT_NAME       : nom du nœud créé dans Jenkins (défaut : pve4-linux).
# BUILD_JOBS       : compilations Rust à la fois (CARGO_BUILD_JOBS ; défaut : tous les fils
#                    du processeur, ou tous moins quatre sur un poste de travail).
# POSTE_DE_TRAVAIL : 1 sur une machine où l'on travaille aussi (14 décembre 2026, agent
#                    revenu sur fab-workstation) : l'agent passe après le reste (priorité
#                    basse du processeur et des disques), le bureau reste réactif.
# Le secret du nœud est demandé à la fin, sans être affiché.
set -euo pipefail

NODE_VERSION="${NODE_VERSION:?Indiquer NODE_VERSION (node --version sur fab-workstation, sans le v)}"
AGENT_NAME="${AGENT_NAME:-pve4-linux}"
JENKINS_URL="${JENKINS_URL:-http://192.168.1.145:8080/}"
PLAYWRIGHT_VERSION="${PLAYWRIGHT_VERSION:-1.63.0}"   # celle de package-lock.json
POSTE_DE_TRAVAIL="${POSTE_DE_TRAVAIL:-0}"
if [ "$POSTE_DE_TRAVAIL" = 1 ]; then
  BUILD_JOBS="${BUILD_JOBS:-$(( $(nproc) > 6 ? $(nproc) - 4 : 2 ))}"
  PRIORITE=$'Nice=10\nIOSchedulingClass=idle\nCPUWeight=20'
else
  BUILD_JOBS="${BUILD_JOBS:-$(nproc)}"
  PRIORITE=""
fi

JH=/home/jenkins
FNM_BIN="$JH/.local/share/fnm/aliases/default/bin"
AGENT_PATH="$JH/.cargo/bin:$JH/.local/bin:$FNM_BIN:/usr/local/bin:/usr/bin:/bin"

# Une commande sous l'utilisateur jenkins, avec le PATH de l'agent.
jk() { sudo -u jenkins -H env PATH="$AGENT_PATH" bash -c "cd ~ && $1"; }

echo "== 1/7 Paquets système =="
sudo apt-get update
sudo apt-get install -y build-essential curl wget file pkg-config git make unzip xdg-utils \
  libwebkit2gtk-4.1-dev libssl-dev librsvg2-dev libdbus-1-dev \
  openjdk-21-jre-headless pipx python3
# FUSE 2, pour l'outil qui assemble l'AppImage (nom du paquet selon la version d'Ubuntu).
sudo apt-get install -y libfuse2t64 || sudo apt-get install -y libfuse2 || echo "⚠ libfuse2 absent : à voir au premier build d'AppImage"

echo "== 2/7 Utilisateur jenkins =="
id jenkins >/dev/null 2>&1 || sudo adduser --disabled-password --gecos "Agent Jenkins" jenkins

echo "== 3/7 Rust et cargo-deny (plusieurs minutes de compilation) =="
jk 'test -x ~/.cargo/bin/rustup || curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal'
jk 'cargo deny --version >/dev/null 2>&1 || cargo install --locked cargo-deny'

echo "== 4/7 Semgrep =="
jk 'test -x ~/.local/bin/semgrep || pipx install semgrep'

echo "== 5/7 Node.js $NODE_VERSION (fnm) =="
jk 'test -x ~/.local/share/fnm/fnm || curl -fsSL https://fnm.vercel.app/install | bash -s -- --skip-shell'
jk "~/.local/share/fnm/fnm install $NODE_VERSION && ~/.local/share/fnm/fnm default $NODE_VERSION"

echo "== 6/7 Chromium pour les tests de l'interface (Playwright $PLAYWRIGHT_VERSION) =="
# Bibliothèques système de Chromium (absentes d'une image serveur), puis le navigateur lui-même.
sudo env PATH="$FNM_BIN:/usr/bin:/bin" npx --yes "playwright@$PLAYWRIGHT_VERSION" install-deps chromium
jk "npx --yes playwright@$PLAYWRIGHT_VERSION install chromium"

echo "== 7/7 Agent Jenkins ($AGENT_NAME) =="
sudo mkdir -p "$JH/agent"
sudo curl -fsSL -o "$JH/agent/agent.jar" "${JENKINS_URL}jnlpJars/agent.jar"
if [ ! -s "$JH/agent/secret" ]; then
  read -r -s -p "Secret du nœud $AGENT_NAME (page Statut du nœud dans Jenkins) : " SECRET; echo
  printf '%s\n' "$SECRET" | sudo tee "$JH/agent/secret" >/dev/null
fi
sudo chown -R jenkins:jenkins "$JH/agent"
sudo chmod 600 "$JH/agent/secret"

sudo tee /etc/systemd/system/jenkins-agent.service >/dev/null <<UNIT
[Unit]
Description=Jenkins agent ($AGENT_NAME)
After=network-online.target
Wants=network-online.target

[Service]
User=jenkins
WorkingDirectory=$JH/agent
Environment="PATH=$AGENT_PATH"
Environment="JAVA_TOOL_OPTIONS=-Djdk.lang.Process.launchMechanism=FORK"
Environment="CARGO_BUILD_JOBS=$BUILD_JOBS"
$PRIORITE
ExecStart=/usr/bin/java --enable-native-access=ALL-UNNAMED -jar $JH/agent/agent.jar -url $JENKINS_URL -secret @$JH/agent/secret -name $AGENT_NAME -webSocket -workDir $JH/agent
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now jenkins-agent

echo
echo "== Vérifications =="
jk 'cargo --version && cargo deny --version && semgrep --version && node --version && npm --version'
java -version 2>&1 | head -n 1
sleep 8
sudo journalctl -u jenkins-agent -n 20 --no-pager | grep -E "Connected|Picked up|ERROR|SEVERE" || echo "⚠ Pas encore de « Connected » : sudo journalctl -u jenkins-agent -f"
