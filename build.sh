#!/usr/bin/env bash
# Build tauri-plugin-native-ui for macOS.
#
# Usage:
#   ./build.sh              # incremental build
#   ./build.sh --clean      # clean + full rebuild
#   ./build.sh --run        # incremental build then launch kitchen-sink
#   ./build.sh --clean --run
#
# Short flags: -c (--clean), -r (--run)

set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"

# --- output helpers ---
cyan='\033[0;36m'
green='\033[0;32m'
gray='\033[0;90m'
red='\033[0;31m'
reset='\033[0m'

step() { printf "\n${cyan}==> %s${reset}\n" "$1"; }
skip() { printf "    ${gray}%s${reset}\n" "$1"; }
ok()   { printf "    ${green}%s${reset}\n" "$1"; }
fail() { printf "\n${red}FAILED: %s${reset}\n" "$1"; exit 1; }

# --- parse flags ---
run=false
clean=false
for arg in "$@"; do
    case "$arg" in
        -r|--run)   run=true ;;
        -c|--clean) clean=true ;;
        *) printf "${red}Unknown flag: %s${reset}\n" "$arg"; exit 1 ;;
    esac
done

# ---------------------------------------------------------------------------
# Step 0: Clean
# ---------------------------------------------------------------------------
if $clean; then
    step "Clean"

    if [ -d "$root/target" ]; then
        rm -rf "$root/target"
        ok "Removed target/"
    fi

    for pkg_dir in "$root/packages"/*/; do
        pkg_name="$(basename "$pkg_dir")"
        if [ -d "${pkg_dir}dist" ]; then
            rm -rf "${pkg_dir}dist"
            ok "Removed ${pkg_name}/dist"
        fi
        if [ -d "${pkg_dir}node_modules/.vite" ]; then
            rm -rf "${pkg_dir}node_modules/.vite"
            ok "Removed ${pkg_name}/node_modules/.vite"
        fi
    done

    for example_dir in "$root/examples"/*/; do
        example_name="$(basename "$example_dir")"
        if [ -d "${example_dir}node_modules/.vite" ]; then
            rm -rf "${example_dir}node_modules/.vite"
            ok "Removed ${example_name}/node_modules/.vite"
        fi
    done

    if [ -f "$root/.js-build-stamp" ]; then
        rm -f "$root/.js-build-stamp"
        ok "Removed .js-build-stamp"
    fi
fi

# ---------------------------------------------------------------------------
# Step 1: pnpm install
# Cache: skip when node_modules/.modules.yaml is newer than pnpm-lock.yaml
# ---------------------------------------------------------------------------
step "pnpm install"

lock_file="$root/pnpm-lock.yaml"
modules_yaml="$root/node_modules/.modules.yaml"

need_install=true
if [ -f "$modules_yaml" ] && [ -f "$lock_file" ] && [ "$modules_yaml" -nt "$lock_file" ]; then
    need_install=false
    skip "node_modules up to date (cache hit)"
fi

if $need_install; then
    (cd "$root" && pnpm install --frozen-lockfile) || fail "pnpm install"
    ok "Done"
fi

# ---------------------------------------------------------------------------
# Step 2: JS packages build
# Cache: skip when .js-build-stamp is newer than all packages/*/src files
# ---------------------------------------------------------------------------
step "JS packages build"

stamp="$root/.js-build-stamp"

need_js_build=true
if [ -f "$stamp" ]; then
    newer=$(find "$root/packages" \
        -not \( -path "*/node_modules/*" -o -path "*/dist/*" \) \
        -newer "$stamp" -type f -print -quit 2>/dev/null || true)
    if [ -z "$newer" ]; then
        need_js_build=false
        skip "JS packages up to date (cache hit)"
    fi
fi

if $need_js_build; then
    (cd "$root" && pnpm --filter "./packages/*" --if-present build) || fail "pnpm packages build"
    touch "$stamp"
    ok "Done"
fi

# ---------------------------------------------------------------------------
# Step 3: Rust build
# Cargo handles incremental compilation — no explicit cache check needed.
# ---------------------------------------------------------------------------
step "Rust build"

(cd "$root" && cargo build --workspace) || fail "cargo build --workspace"
ok "Done"

# ---------------------------------------------------------------------------
# Step 4: Run (optional)
# kitchen-sink-react dev server
# ---------------------------------------------------------------------------
if $run; then
    step "Run kitchen-sink-react"
    (cd "$root" && pnpm --filter kitchen-sink-react dev) || fail "pnpm --filter kitchen-sink-react dev"
fi

printf "\n${green}Build complete.${reset}\n"
