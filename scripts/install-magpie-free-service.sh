#!/usr/bin/env bash
# Install the native Magpie free-only pool using the already-running Nous OAuth proxy
# and Speider's existing evidence refresh. No upstream credential is copied.
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/.." && pwd)"
state="${SMARTGATEWAY_FREE_STATE:-$HOME/.local/state/smartgateway-free}"
units="$HOME/.config/systemd/user"
bin="${MAGPIE_BINARY:?Supply the already verified Magpie executable path}"
node="$(command -v node)"
expected=9443ef91df16260306234b09dc2f5f13d9b8158814e5ad7b8a0861fb83597da5
printf '%s  %s\n' "$expected" "$bin" | sha256sum -c
test -f "$root/dist/cli.js"
test -r "$HOME/.local/state/speider/model-market/nous.json"
mkdir -p "$state/home" "$state/config" "$units"
chmod 700 "$state" "$state/home" "$state/config"
# Refuse a different existing installation rather than replacing its config.
guard_unit="$units/smartgateway-free-market.service"
magpie_unit="$units/smartgateway-magpie.service"
for f in "$guard_unit" "$magpie_unit"; do
  if test -e "$f" && ! grep -q 'Managed by install-magpie-free-service.sh' "$f"; then
    echo "Refusing to replace unmanaged unit $f" >&2; exit 1
  fi
done
"$node" --input-type=module - "$state" "$HOME" <<'JS'
import {writeFileSync} from 'node:fs';
const [state,home]=process.argv.slice(2);
writeFileSync(state+'/gateway.json',JSON.stringify({schema:'smartgateway.config.v1',upstreams:{'nous-free':{baseUrl:'http://127.0.0.1:8645/v1',model:'free-market',route:'FREE',maxCostUsd:0,freeMarket:{provider:'nous',evidencePath:home+'/.local/state/speider/model-market/nous.json'}}}},null,2)+'\n',{mode:0o600});
JS
cat >"$guard_unit" <<EOF
# Managed by install-magpie-free-service.sh
[Unit]
Description=SmartGateway free market policy and Nous transport
[Service]
Type=simple
WorkingDirectory=$root
ExecStart=$node $root/dist/cli.js gateway serve --config $state/gateway.json --port 8798 --ledger $state/ledger.jsonl
Restart=on-failure
RestartSec=3
UMask=0077
NoNewPrivileges=yes
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now smartgateway-free-market.service
systemctl --user restart smartgateway-free-market.service
for i in {1..15}; do
  if curl -fsS --max-time 2 http://127.0.0.1:8798/gw/nous-free/v1/models >"$state/models.json"; then break; fi
  sleep 1
done
"$node" -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1])); if(!d.data?.length) process.exit(1); console.log("Verified catalog:",d.data.map(x=>x.id).join(", "))' "$state/models.json"
mp() { env -i PATH=/usr/bin:/bin HOME="$state/home" XDG_CONFIG_HOME="$state/config" DO_NOT_TRACK=1 MAGPIE_NO_ACCOUNTS=1 MAGPIE_ADDR=127.0.0.1:3425 "$bin" "$@"; }
mp settings set noStats on
mp settings set noUsageStats on
mp settings set noAutoUpdate on
mp settings set noAutoDownload on
mp group auto off
if ! mp provider nous-guard >/dev/null 2>&1; then
  mp provider add "SmartGateway Nous free" id=nous-guard url=http://127.0.0.1:8798/gw/nous-free/v1 key=local-only
fi
mp provider set nous-guard stream=off patience=off free=yes
mp provider fallback nous-guard none
mp provider models nous-guard all
mp provider refresh-every nous-guard 10m
mp group add free 'models=nous-guard/*:free' routing=order stays=off
cat >"$magpie_unit" <<EOF
# Managed by install-magpie-free-service.sh
[Unit]
Description=SmartGateway native Magpie free-only routing
Requires=smartgateway-free-market.service
After=smartgateway-free-market.service
[Service]
Type=simple
WorkingDirectory=$state
ExecStart=/usr/bin/env -i PATH=/usr/bin:/bin HOME=$state/home XDG_CONFIG_HOME=$state/config DO_NOT_TRACK=1 MAGPIE_NO_ACCOUNTS=1 MAGPIE_ADDR=127.0.0.1:3425 $bin serve
Restart=on-failure
RestartSec=3
UMask=0077
NoNewPrivileges=yes
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now smartgateway-magpie.service
systemctl --user restart smartgateway-magpie.service
for i in {1..15}; do
  if curl -fsS --max-time 2 -H 'Authorization: Bearer magpie' http://127.0.0.1:3425/v1/models >"$state/magpie-models.json"; then break; fi
  sleep 1
done
"$node" -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1]));if(!d.data?.some(x=>x.id==="group/free"))process.exit(1);console.log("Magpie pool available:",d.data.map(x=>x.id).join(", "))' "$state/magpie-models.json"
