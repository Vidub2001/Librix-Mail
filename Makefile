# Librix Mail — contrôles qualité et sécurité (lot 0 de docs/plan-lots.md).
#
#   make audit            tous les contrôles ; passe au vert sur l'état actuel,
#                         les findings connus étant « acceptés temporairement »
#   make audit-baseline   (re)crée le relevé des avis acceptés de cargo-deny
#   make clippy-strict    Clippy sans tolérance (le même contrôle que make audit)
#   make fmt              vérifie la mise en forme Rust (cargo fmt pour la corriger)
#   make semgrep-test     vérifie les règles Semgrep sur leurs fichiers de test
#   make hooks            Semgrep avant chaque commit (crochet git du dépôt)
#   make sonar            analyse SonarQube (SONAR_HOST_URL et SONAR_TOKEN requis)
#   make fuzz DUREE=60    fuzzing, DUREE secondes par cible (nightly + cargo-fuzz)
#   make ui-test          tests de l'interface dans Chromium (Playwright, lot E4)
#   make flatpak          construit et installe le Flatpak (packaging/flatpak/README.md)
#   make snap             construit le snap (packaging/snap/README.md)
#   make ci               make audit pour l'intégration continue (Jenkinsfile, lot G5) :
#                         tests de l'interface obligatoires
#   make audit-tools      vérifie que les outils sont installés
#   make fusion LOT=lot-xx [MESSAGE="Fusion du lot XX (résumé)"]
#                         fusionne un lot dans main, puis supprime sa branche
#                         sur Gitea et en local (dépôt de travail seulement)
#
# Les rapports sont écrits dans target/audit/ (ignoré par git).

SHELL  := /bin/bash
PYTHON ?= python3
# Image du scanner SonarQube, épinglée par son empreinte (audit 0.5.0) : elle
# reçoit le jeton SonarQube et le réseau de l'hôte. Voir `make sonar`.
SONAR_SCANNER_IMAGE ?= sonarsource/sonar-scanner-cli@sha256:8bb84373f00346f9a579adb7ccb2999f8cd050ab7167fa9ae08a16069de03c84
OUT    := target/audit
CLIPPY_JSON := $(OUT)/clippy.json
# Version de l'application (src-tauri/Cargo.toml), envoyée à SonarQube (lot L1) :
# le « nouveau code » y est compté depuis la version précédente.
VERSION := $(shell sed -n 's/^version = "\(.*\)"/\1/p' src-tauri/Cargo.toml | head -n 1)

.PHONY: audit ci ispdb ispdb-age front-test typecheck front-coverage ui-test ui-test-if-ready audit-baseline audit-tools flatpak flatpak-sources flatpak-lint snap deny npm-audit semgrep semgrep-test \
        fmt clippy clippy-strict panic-unwind fuzz-lock test corpus corpus-test sonar fuzz hooks help fusion

help:
	@sed -n '2,23p' Makefile

audit: audit-tools deny npm-audit ispdb-age semgrep fmt clippy panic-unwind fuzz-lock test corpus typecheck front-test ui-test-if-ready
	@echo
	@echo "✔ make audit : vert (findings connus acceptés temporairement, voir security/)"

# Intégration continue (lot G5) : les mêmes contrôles, mais un Chromium absent
# fait échouer le build au lieu de sauter les tests de l'interface.
ci: audit-tools deny npm-audit ispdb-age semgrep fmt clippy panic-unwind fuzz-lock test corpus typecheck front-test ui-test
	@echo
	@echo "✔ make ci : vert"

audit-tools:
	@$(PYTHON) scripts/audit/check_tools.py

# Copie de l'ISPDB de Thunderbird (lot I1) : `make ispdb` la rafraîchit (réseau),
# `make audit` refuse une copie de plus de 60 jours.
ispdb:
	$(PYTHON) scripts/ispdb.py maj

ispdb-age:
	@$(PYTHON) scripts/ispdb.py age 60

$(OUT):
	@mkdir -p $(OUT)

# --- Dépendances --------------------------------------------------------------

deny:
	cargo deny check --hide-inclusion-graph advisories bans licenses sources

npm-audit: | $(OUT)
	@npm audit --json > $(OUT)/npm-audit.json || true
	@$(PYTHON) scripts/audit/npm_audit_gate.py $(OUT)/npm-audit.json security/accepted.toml

# --- Règles maison ------------------------------------------------------------

# Bloquant depuis le lot 8 : la moindre occurrence fait échouer, et les règles
# sont d'abord vérifiées sur leurs fichiers de test (une règle cassée ne
# trouverait plus rien). Exceptions : docs/AUDIT.md.
semgrep: semgrep-test | $(OUT)
	@rm -f $(OUT)/semgrep.json
	@semgrep scan --config .semgrep/rules --metrics=off --json --quiet --exclude .semgrep \
		--output $(OUT)/semgrep.json || true
	@$(PYTHON) scripts/audit/semgrep_gate.py $(OUT)/semgrep.json .

semgrep-test:
	@semgrep --test .semgrep/rules

# Crochet git versionné (scripts/hooks/pre-commit) : Semgrep avant chaque commit.
hooks:
	git config core.hooksPath scripts/hooks
	@echo "✔ Semgrep tournera avant chaque commit qui touche du code (git commit --no-verify pour passer outre)"

# --- Clippy -------------------------------------------------------------------

# Bloquant depuis le lot 8 : aucune alerte tolérée. Depuis le lot 10, les
# règles sont dans Cargo.toml ([workspace.lints], d'après BeautifulRust) et
# clippy.toml : cargo clippy seul, l'éditeur et make audit appliquent les mêmes.
# Une exception s'écrit dans le code, avec sa raison :
#   #[expect(clippy::…, reason = "…")]
# (voir docs/AUDIT.md).
CLIPPY_LINTS :=

clippy:
	cargo clippy --workspace --all-targets -- -D warnings $(CLIPPY_LINTS)

clippy-strict: clippy

# Rapport JSON pour SonarQube (make sonar), en avertissements pour tout voir.
$(CLIPPY_JSON): | $(OUT)
	cargo clippy --workspace --all-targets --message-format=json \
		-- $(CLIPPY_LINTS) > $(CLIPPY_JSON)

# --- Mise en forme et déroulement des paniques (lot 10e) ---------------------

# Mise en forme vérifiée, jamais corrigée ici : `cargo fmt` la corrige.
fmt:
	cargo fmt --all -- --check

# fuzz/Cargo.lock doit suivre le code (lot J4) : le fuzzing n'étant pas
# construit par l'audit, il est resté figé du lot G4 à la version 0.3.4 sans
# que rien le signale. `--locked` échoue s'il faudrait le modifier.
fuzz-lock:
	@cd fuzz && cargo metadata --locked --format-version 1 >/dev/null 2>&1 \
		|| { echo "✘ fuzz/Cargo.lock n'est plus à jour : (cd fuzz && cargo metadata --format-version 1 >/dev/null), puis le commiter"; exit 1; }
	@echo "✔ fuzz/Cargo.lock à jour"

# mimeparse.rs rattrape une panique de mail-parser (catch_unwind) : ce filet
# disparaîtrait sans bruit avec panic = "abort". On refuse donc ce réglage dans
# les Cargo.toml du dépôt, dans .cargo/config(.toml) et dans RUSTFLAGS.
PANIC_FILES := Cargo.toml src-tauri/Cargo.toml $(wildcard crates/*/Cargo.toml) $(wildcard .cargo/config .cargo/config.toml src-tauri/.cargo/config.toml)

panic-unwind:
	@if grep -nE 'panic[[:space:]]*=[[:space:]]*"abort"|panic=abort' $(PANIC_FILES) \
		|| [[ "$$RUSTFLAGS $$CARGO_ENCODED_RUSTFLAGS" == *panic=abort* ]]; then \
		echo "✘ panic = \"abort\" interdit : il supprimerait le filet de mimeparse.rs (docs/AUDIT.md)"; exit 1; \
	else echo "✔ Paniques déroulées : le filet de mimeparse.rs reste actif"; fi

# --- Tests ---------------------------------------------------------------------

# Tous les tests Rust : unitaires, faux serveur IMAP, droits des fenêtres,
# version de SQLite (relecture du 10 novembre 2026 : make audit ne les lançait pas).
test:
	cargo test --workspace --quiet

# --- Corpus de mails piégés et scénarios de perte de données -------------------

corpus:
	@$(PYTHON) scripts/audit/corpus_check.py tests/corpus
	cargo test -p librixmail --test corpus --quiet

# Types TypeScript (comme `npm run build`) : sans ce contrôle, une option
# disparue d'une bibliothèque n'apparaissait qu'au build de Jenkins (lot AP).
typecheck:
	npx tsc --noEmit

# Tests du frontend sans navigateur (Node 22.18 ou plus récent).
front-test:
	@npm test --silent

# Couverture des mêmes tests, au format lcov, pour SonarQube (make sonar, lot J8c).
front-coverage: | $(OUT)
	node --import ./tests/frontend/setup.mjs --experimental-test-coverage --test-coverage-include='src/**' \
		--test-reporter=dot --test-reporter-destination=stdout \
		--test-reporter=lcov --test-reporter-destination=$(OUT)/lcov.info --test tests/frontend/*.test.mjs

# Tests de l'interface dans Chromium (lot E4, tests/ui/) : version web en mode
# démonstration, comptes fictifs, sans réseau. Installation une fois :
#   npm install && npx playwright install chromium
ui-test:
	npx playwright test

# Dans make audit : lancés si Playwright et Chromium sont installés, signalés sinon.
UI_READY = node --input-type=module -e "import { chromium } from '@playwright/test'; import { existsSync } from 'node:fs'; process.exit(existsSync(chromium.executablePath()) ? 0 : 1)" 2>/dev/null
ui-test-if-ready:
	@if $(UI_READY); then npx playwright test; \
	else echo "⚠ Tests de l'interface non lancés : npx playwright install chromium (voir make ui-test)"; fi

# --- Flatpak (lot PK2, mode d'emploi : packaging/flatpak/README.md) ----------

FLATPAK_TOOLS ?= $(HOME)/outils/flatpak-builder-tools
FLATPAK_DIR = packaging/flatpak
FLATPAK_ID = fr.librixmail.Client
# Python du système : celui pour lequel apt installe python3-aiohttp et python3-tomlkit.
FLATPAK_PYTHON ?= /usr/bin/python3

# Sources des crates et des paquets npm, pour une construction sans réseau :
# à refaire après chaque changement de Cargo.lock ou de package-lock.json.
flatpak-sources:
	@mkdir -p $(FLATPAK_DIR)/generated
	$(FLATPAK_PYTHON) $(FLATPAK_TOOLS)/cargo/flatpak-cargo-generator.py Cargo.lock -o $(FLATPAK_DIR)/generated/cargo-sources.json
	node $(FLATPAK_DIR)/npm-lock-complet.mjs
	flatpak-node-generator --no-requests-cache npm package-lock.json -o $(FLATPAK_DIR)/generated/node-sources.json
	$(FLATPAK_PYTHON) $(FLATPAK_DIR)/sans-navigateurs.py $(FLATPAK_DIR)/generated/node-sources.json

# Construit le Flatpak, l'installe pour l'utilisateur et en fait un fichier
# target/Librix.Mail_x86_64.flatpak (celui des versions publiées).
flatpak: flatpak-sources
	flatpak-builder --user --install --force-clean --install-deps-from=flathub \
		--state-dir=target/flatpak-builder --repo=target/flatpak-repo \
		target/flatpak-build $(FLATPAK_DIR)/$(FLATPAK_ID).yml
	flatpak build-bundle --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo \
		target/flatpak-repo target/Librix.Mail_x86_64.flatpak $(FLATPAK_ID)
	@echo "✔ target/Librix.Mail_x86_64.flatpak ; lancer : flatpak run $(FLATPAK_ID)"

# Contrôles de Flathub (flatpak install --user flathub org.flatpak.Builder).
flatpak-lint:
	flatpak run --command=flatpak-builder-lint org.flatpak.Builder manifest $(FLATPAK_DIR)/$(FLATPAK_ID).yml
	flatpak run --command=flatpak-builder-lint org.flatpak.Builder appstream $(FLATPAK_DIR)/$(FLATPAK_ID).metainfo.xml
	flatpak run --command=desktop-file-validate org.flatpak.Builder $(FLATPAK_DIR)/$(FLATPAK_ID).desktop

# --- Snap (lot PK3, mode d'emploi : packaging/snap/README.md) -----------------

# Construit dans un conteneur LXD (snapcraft) : target/librixmail_<version>_amd64.snap.
snap:
	@mkdir -p target
	snapcraft pack --use-lxd --output target/
	@ls -l target/librixmail_*_amd64.snap

# --- Fuzzing (lot 8, mode d'emploi : fuzz/README.md) ---------------------------

DUREE ?= 60
fuzz:
	scripts/fuzz.sh $(DUREE)

# --- Relevé initial des findings acceptés --------------------------------------

audit-baseline: | $(OUT)
	@$(PYTHON) scripts/audit/deny_baseline.py --clear deny.toml
	@cargo deny --format json check advisories > $(OUT)/deny.json 2>&1 || true
	@$(PYTHON) scripts/audit/deny_baseline.py $(if $(ACCEPTER_NOUVEAUX),--accept-new) $(OUT)/deny.json deny.toml

# --- SonarQube ----------------------------------------------------------------

# URL et jeton viennent de l'environnement, jamais du dépôt. Le scanner les lit
# directement dans SONAR_HOST_URL et SONAR_TOKEN (seuls les noms sont transmis
# à Docker, pas les valeurs).
# Fusion d'un lot (lot de rangement, 29 novembre 2026) : script de travail,
# absent du dépôt public (scripts/publication-exclue.txt).
fusion:
	@test -n "$(LOT)" || { echo "Usage : make fusion LOT=lot-xx [MESSAGE=\"Fusion du lot XX (résumé)\"]"; exit 2; }
	@test -x scripts/fusionner-lot.sh || { echo "make fusion : réservé au dépôt de travail (Gitea)"; exit 1; }
	@scripts/fusionner-lot.sh "$(LOT)" $(if $(MESSAGE),"$(MESSAGE)")

sonar: | $(OUT)
	@test -n "$$SONAR_HOST_URL" || { echo "SONAR_HOST_URL non défini (ex. export SONAR_HOST_URL=http://sonarqube.exemple.lan:9000)"; exit 1; }
	@test -n "$$SONAR_TOKEN"    || { echo "SONAR_TOKEN non défini (jeton à créer dans SonarQube › Mon compte › Sécurité)"; exit 1; }
	@# Rapport Clippy refait à chaque analyse (lot L1) : un fichier resté d'une
	@# analyse précédente réimporterait des alertes corrigées depuis.
	@$(MAKE) --no-print-directory -B $(CLIPPY_JSON)
	@$(PYTHON) scripts/audit/clippy_gate.py sonar $(CLIPPY_JSON) $(OUT)/clippy-sonar.json
	@$(MAKE) --no-print-directory front-coverage
	@echo "SonarQube : version $(VERSION)"
	@if command -v sonar-scanner >/dev/null; then \
		sonar-scanner -Dsonar.projectVersion=$(VERSION); \
	else \
		case "$(SONAR_SCANNER_IMAGE)" in *@sha256:*) ;; *) \
			echo "SONAR_SCANNER_IMAGE doit être épinglée par son empreinte (audit 0.5.0) :"; \
			echo "  docker pull sonarsource/sonar-scanner-cli:latest"; \
			echo "  docker inspect --format '{{index .RepoDigests 0}}' sonarsource/sonar-scanner-cli:latest"; \
			echo "puis reporter la valeur dans le Makefile (SONAR_SCANNER_IMAGE)."; exit 1;; \
		esac; \
		docker run --rm --network host -e SONAR_HOST_URL -e SONAR_TOKEN \
			-v "$$PWD:/usr/src" -w /usr/src $(SONAR_SCANNER_IMAGE) -Dsonar.projectVersion=$(VERSION); \
	fi
