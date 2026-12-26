#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url=http://127.0.0.1:4187
running() {
  curl -fsS --max-time 1 "$url/" 2>/dev/null | grep -q '<title>Resume Studio</title>'
}
if running; then
  open "$url"
  exit
fi
if [[ ! -d node_modules ]] || ! command -v tectonic >/dev/null; then
  echo "Please complete installation as described in README.md."
  exit 1
fi
if [[ ! -f dist/index.html ]]; then npm run build; fi
(
  for attempt in {1..60}; do
    if running; then open "$url"; exit; fi
    sleep 0.25
  done
) &
exec npm start
