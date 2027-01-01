#!/bin/bash
set -euo pipefail

root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT
mkdir -p "$root/bin" "$root/app/node_modules/.bin" "$root/home"
export MUSICKY_PREFIX="$root/app" MUSICKY_VERSION=1.2.3 HOME="$root/home" LOG="$root/log"
export PATH="$root/bin:$PATH"

cat > "$root/bin/uv" <<'EOF'
#!/bin/bash
echo "$*" >> "$LOG"
if [[ "$1" == sync ]]; then
  mkdir -p "$UV_PROJECT_ENVIRONMENT"
elif [[ "${FAIL_SETUP:-}" == 1 ]]; then
  exit 1
fi
EOF
cat > "$root/app/node_modules/.bin/tsx" <<'EOF'
#!/bin/bash
echo "server $NODE_ENV $UV_PROJECT_ENVIRONMENT $*" >> "$LOG"
EOF
chmod +x "$root/bin/uv" "$root/app/node_modules/.bin/tsx"
launcher="$(cd "$(dirname "$0")" && pwd)/musicky"
[[ "$(bash "$launcher" --version)" == "musicky 1.2.3" ]]
if FAIL_SETUP=1 bash "$launcher"; then
  echo "Setup failure was ignored" >&2
  exit 1
fi
[[ ! -e "$HOME/Library/Application Support/Musicky/python/.musicky-setup-1.2.3" ]]
bash "$launcher"
bash "$launcher"
[[ "$(grep -c '^run ' "$LOG")" == 2 ]]
[[ "$(grep -c '^server production ' "$LOG")" == 2 ]]
MUSICKY_VERSION=1.2.4 bash "$launcher"
[[ "$(grep -c '^run ' "$LOG")" == 3 ]]
echo "Launcher tests passed"
