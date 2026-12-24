#!/usr/bin/env bash
# Prepares preprod beside production, through the unchanged installer in scripts/o2switch.
# It fetches nothing, deploys nothing and leaves polling as it was: off on a first installation.
# Usage, as the cPanel user: bash scripts/preprod/install.sh /absolute/path/to/php
set -euo pipefail
php=${1:?Usage: bash scripts/preprod/install.sh /absolute/path/to/php}
[[ "$php" == /* && -x "$php" ]] || { echo 'Give the absolute path of the PHP binary.' >&2; exit 1; }
[[ "$HOME" == /home/* && "$(realpath "$HOME")" == "$HOME" ]] || { echo 'HOME must be a real directory under /home.' >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
root="$HOME/apps/tumbleworks-preprod"
checkout="$HOME/repositories/tumbleworks-preprod"
[[ -d "$checkout/.git" ]] || { echo "Clone the preprod branch into $checkout first." >&2; exit 1; }
# cPanel makes a real directory when the subdomain comes first; the controller needs a symlink.
[[ ! -e "$root/current" || -L "$root/current" ]] || { echo "$root/current is a real directory. Move it away and run this again." >&2; exit 1; }
bash "$here/../o2switch/install.sh" "$root" >/dev/null
"$php" "$here/configure.php" "$HOME"
printf 'Document root: %s/current/public\n' "$root"
printf 'Cron, once a deployment by hand has worked: /bin/bash %s/control/run.sh %s poll\n' "$root" "$php"
