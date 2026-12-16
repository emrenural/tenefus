#!/bin/bash
# Teneffüs'ü açar. Finder'da çift tıklayın.
cd "$(dirname "$0")" || exit 1
for d in /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin"; do [ -d "$d" ] && PATH="$d:$PATH"; done
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js bulunamadı. https://nodejs.org adresinden LTS sürümünü kurup bu dosyayı yeniden açın."
  open "https://nodejs.org"
  read -r -p "Kapatmak için Enter'a basın…" _
  exit 1
fi
node scripts/baslat.mjs
status=$?
[ $status -ne 0 ] && read -r -p "Kapatmak için Enter'a basın…" _
exit $status
