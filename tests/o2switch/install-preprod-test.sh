#!/usr/bin/env bash
# Runs the preprod installer in a disposable home, beside a stand-in for production.
set -euo pipefail
cd "$(dirname "$0")/../.."
php=$(realpath "$(command -v php)")
home=$(mktemp -d "$HOME/preprod-install-test-XXXXXX")
trap 'rm -rf "$home"' EXIT
root="$home/apps/tumbleworks-preprod"
install() { HOME="$home" bash scripts/preprod/install.sh "$php"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

mkdir -p "$home/apps/tumbleworks/control" "$home/repositories"
echo production > "$home/apps/tumbleworks/control/config.json"
before=$(cd "$home/apps/tumbleworks" && find . -printf '%p %m %T@\n' | sort)

if install 2>/dev/null; then fail 'it must ask for the checkout first'; fi
[[ ! -e "$root" ]] || fail 'a refused installation must leave nothing behind'
git init -q "$home/repositories/tumbleworks-preprod"
# cPanel creates this when the subdomain is added before the installation.
mkdir -p "$root/current/public"
if install 2>/dev/null; then fail 'a real current directory must be refused'; fi
[[ ! -e "$root/control" ]] || fail 'nothing may be installed around a real current directory'
rm -r "$root"

install | grep -qF "Document root: $root/current/public" || fail 'it must print the document root'
[[ -L "$root/current" && -s "$root/current/public/index.html" ]] || fail 'the placeholder page is missing'
[[ ! -e "$root/state/enabled" ]] || fail 'polling must start off'
[[ "$(stat -c %a "$root/control/config.json")" == 600 ]] || fail 'the configuration must be private'
bash "$root/control/run.sh" "$php" status
grep -q '"enabled": false' "$root/logs/cron.log" || fail 'the installed controller must accept its configuration'

touch "$root/state/enabled"
config=$(<"$root/control/config.json")
install >/dev/null
[[ -e "$root/state/enabled" && "$config" == "$(<"$root/control/config.json")" ]] || fail 'an update must keep the configuration and polling'
[[ "$before" == "$(cd "$home/apps/tumbleworks" && find . -printf '%p %m %T@\n' | sort)" ]] || fail 'production must not change'
echo 'Preprod installer tests passed: refusals, placeholder, private settings, polling off, safe updates, production untouched.'
