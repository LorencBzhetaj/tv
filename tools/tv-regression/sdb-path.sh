# Finds sdb for the TV tools (sourced). LORI_SDB always wins and is never replaced by another copy. Otherwise: Tizen
# Studio, then PATH, and the VS Code extension's copy last, because Windows Smart App Control can refuse that one.
lori_sdb() {
  if [ -n "${LORI_SDB:-}" ]; then [ -f "$LORI_SDB" ] && { echo "$LORI_SDB"; return 0; }; echo "LORI_SDB does not exist: $LORI_SDB" >&2; return 1; fi
  local d f
  for d in "${TIZEN_STUDIO:-}" /c/tizen-studio "$HOME/tizen-studio"; do
    [ -n "$d" ] && for f in "$d/tools/sdb.exe" "$d/tools/sdb"; do [ -f "$f" ] && { echo "$f"; return 0; }; done
  done
  command -v sdb && return 0
  f="$HOME/.tizen-extension-platform/server/sdktools/data/tools/sdb.exe"
  [ -f "$f" ] && { echo "$f"; return 0; }
  echo "sdb was not found. Install Tizen Studio or set LORI_SDB=<path to sdb>." >&2; return 1
}
