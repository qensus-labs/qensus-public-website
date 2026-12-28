#!/usr/bin/env bash
# Uploads the built site to Vimexx over FTPS (FTP with explicit TLS).
#
# Usage: scripts/deploy.sh <folder>
# Needs: VIMEXX_HOST, VIMEXX_TARGET_DIR, VIMEXX_USERNAME, VIMEXX_PASSWORD
#
# The login must never reach a log. So this script never uses "set -x", never puts
# the login on a command line, and never prints what the FTP program says.
set +x
set -euo pipefail
umask 077

fail() { echo "Error: $1" >&2; exit 1; }

for name in VIMEXX_HOST VIMEXX_TARGET_DIR VIMEXX_USERNAME VIMEXX_PASSWORD; do
  [[ -n "${!name:-}" ]] || fail "$name is not set. Add it to the qensus.com environment in GitHub."
  [[ "${!name}" != *$'\n'* && "${!name}" != *$'\r'* ]] || fail "$name contains a line break."
done
[[ "$VIMEXX_HOST" =~ ^[A-Za-z0-9.-]+$ ]] || fail "VIMEXX_HOST must be a server name only, without ftp:// or a port."
[[ "$VIMEXX_TARGET_DIR" =~ ^/[A-Za-z0-9._/-]*$ && "$VIMEXX_TARGET_DIR" != *..* ]] || fail "VIMEXX_TARGET_DIR must be a full path that starts with /."

site=${1:?Usage: scripts/deploy.sh <folder>}
[[ -s "$site/index.html" && -s "$site/.htaccess" ]] || fail "$site does not hold a complete build."
site=$(cd "$site" && pwd)
marker=.qensus-site

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export LFTP_HOME="$work" LFTP_PASSWORD="$VIMEXX_PASSWORD"
unset VIMEXX_PASSWORD

# Quote a value for use between double quotes in an lftp script.
quote() { local v=${1//\\/\\\\}; printf '"%s"' "${v//\"/\\\"}"; }

# Runs the lftp commands from standard input. All output goes to a private file.
ftp() {
  {
    cat <<'SETTINGS'
set cmd:fail-exit true
set ftp:ssl-force true
set ftp:ssl-protect-data true
set ftp:ssl-protect-list true
set ssl:verify-certificate true
set ssl:check-hostname true
set net:timeout 30
set net:max-retries 3
set net:reconnect-interval-base 5
SETTINGS
    echo "open --env-password --user $(quote "$VIMEXX_USERNAME") ftp://$VIMEXX_HOST"
    echo "cd $(quote "$VIMEXX_TARGET_DIR")"
    cat
  } > "$work/commands"
  lftp -f "$work/commands" > "$work/output" 2>&1
}

explain() {
  if grep -qiE 'certificate|ssl_connect|gnutls|not match' "$work/output"; then
    fail "the TLS certificate was not accepted. Set VIMEXX_HOST to the name on the certificate of the server."
  elif grep -qiE 'login (failed|incorrect)|not logged in|530' "$work/output"; then
    fail "the server refused the login. Check VIMEXX_USERNAME and VIMEXX_PASSWORD."
  elif grep -qiE 'name or service|not known|no address' "$work/output"; then
    fail "VIMEXX_HOST was not found."
  elif grep -qiE 'timed out|timeout|refused|max-retries' "$work/output"; then
    fail "no connection. The firewall of the hosting may block GitHub."
  elif grep -qiE '550|no such file|access failed' "$work/output"; then
    fail "$1 VIMEXX_TARGET_DIR may not exist, or the account may not write there."
  fi
  fail "$1"
}

echo "Checking the target folder."
ftp <<< "cls -1a > $(quote "$work/listing")" || explain "the target folder could not be read."

owned=false known=true
while IFS= read -r entry; do
  entry=${entry%/}; entry=${entry##*/}
  case "$entry" in
    "$marker") owned=true ;;
    wp-config.php | wp-content | wp-includes | wp-admin)
      fail "the target folder contains WordPress. Nothing was changed. See 'Going live' in README.md." ;;
    '' | . | .. | .well-known | cgi-bin | .htaccess | .ftpquota | index.html) ;;
    *) known=false ;;
  esac
done < "$work/listing"
[[ $owned == true || $known == true ]] || fail "the target folder holds files that are not from this site. Nothing was changed. Empty it or choose another folder."

keep="--exclude ^\\.well-known/ --exclude ^cgi-bin/ --exclude ^\\.ftpquota\$ --exclude ^\\.qensus-site\$"
echo "This folder is managed by the qensus-site repository. Files that are not part of the site are removed." > "$work/$marker"

echo "Uploading."
# First upload everything, then remove what is no longer part of the site.
ftp <<COMMANDS || explain "the upload did not finish. Run it again."
put -O . $(quote "$work/$marker")
mirror --reverse --transfer-all --no-perms --parallel=4 $keep $(quote "$site") .
mirror --reverse --ignore-time --delete --no-perms $keep $(quote "$site") .
get index.html -o $(quote "$work/index.html")
COMMANDS

cmp -s "$site/index.html" "$work/index.html" || fail "the homepage on the server differs from the build."
echo "Done: $(find "$site" -type f | wc -l) files are on the server."
