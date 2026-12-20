#!/usr/bin/env bash
# Regenerates the golden test data in test/golden/ by compiling the native Swift sources
# (unmodified, read-only) together with a small driver and running it.
# Usage: tools/golden/gen.sh [checksum|shiny|planner|deadbattery|flowplan ...]   (default: every driver listed below)
# Needs macOS with swiftc. The committed JSON files are enough to run `npm test`.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
web="$(cd "$here/../.." && pwd)"
root="$(cd "$web/.." && pwd)"          # the folder holding the native apps
out="$web/test/golden"

if ! command -v swiftc >/dev/null 2>&1; then
  echo "error: swiftc not found. Install the Xcode command line tools (xcode-select --install)." >&2
  echo "       Regenerating golden data needs Swift; running the tests does not." >&2
  exit 1
fi

# Native source files each driver compiles together with its own driver file.
# Sets the SRCS array (paths may contain spaces, so never word-split them).
set_sources_for() {
  SRCS=()
  case "$1" in
    checksum)
      SRCS=("$root/RSChecksum/Sources/RSChecksumCore/SeedSettings.swift"
            "$root/RSChecksum/Sources/RSChecksumCore/NameCharset.swift"
            "$root/RSChecksum/Sources/RSChecksumCore/GeneratedCharset.swift") ;;
    shiny|planner|flowplan)
      SRCS=("$root/RSChecksum/Sources/RSChecksumCore/SeedSettings.swift"
            "$root/RSChecksum/Sources/RSChecksumCore/NameCharset.swift"
            "$root/RSChecksum/Sources/RSChecksumCore/GeneratedCharset.swift"
            "$root/RSChecksum/Sources/RSChecksumCore/ShinyTargets.swift") ;;
    deadbattery)
      SRCS=("$root/PandoraMac/Sources/PandoraCore/Gen3.swift"
            "$root/PandoraMac/Sources/PandoraCore/Rng.swift"
            "$root/PandoraMac/Sources/PandoraCore/Gen5Seed.swift"
            "$root/PandoraMac/Sources/PandoraCore/NazoTable.swift") ;;
    *) return 1 ;;
  esac
}

drivers=("$@")
[ ${#drivers[@]} -eq 0 ] && drivers=(checksum shiny planner deadbattery flowplan)

# Hash the native source folders before and after: the tool must not modify them.
hash_native() {
  find "$root/RSChecksum/Sources" "$root/PandoraMac/Sources" "$root/FlowTimerMac/Sources" -type f -name '*.swift' -print0 2>/dev/null \
    | LC_ALL=C sort -z | xargs -0 shasum | shasum
}
before="$(hash_native)"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"

for name in "${drivers[@]}"; do
  if ! set_sources_for "$name"; then
    echo "error: unknown driver '$name'" >&2; exit 1
  fi
  for f in "${SRCS[@]}"; do [ -f "$f" ] || { echo "error: native source missing: $f" >&2; exit 1; }; done
  echo "building $name driver..."
  swiftc -O -parse-as-library -module-name "Golden_$name" -o "$tmp/$name" "${SRCS[@]}" "$here/$name.swift"
  "$tmp/$name" "$out/$name.json"
  echo "wrote test/golden/$name.json"
done

after="$(hash_native)"
if [ "$before" != "$after" ]; then
  echo "error: the native source folders changed while generating (they must not)" >&2
  exit 1
fi
