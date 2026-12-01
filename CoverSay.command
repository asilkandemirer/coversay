#!/bin/zsh
set -u
cd -- "${0:A:h}" || exit 1
export PORT=${PORT:-3012}
address="http://127.0.0.1:$PORT"

ready() {
  curl --noproxy '*' -fsS --max-time 2 "$address/benchmark.json" -o /dev/null 2>&1
}

if ready; then
  open "$address/#work"
  exit 0
fi

runtime=
for candidate in "$(command -v node || true)" /opt/homebrew/bin/node /usr/local/bin/node /Applications/ChatGPT.app/Contents/Resources/node /Applications/Codex.app/Contents/Resources/node; do
  if [[ -x "$candidate" ]] && "$candidate" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
    runtime="$candidate"
    break
  fi
done
if [[ -z "$runtime" ]]; then
  print 'CoverSay için Node.js 22 veya üzeri gerekiyor.'
  exit 1
fi

"$runtime" --env-file-if-exists=.env server.js &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
trap 'exit 130' INT TERM
for attempt in {1..100}; do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    wait "$server_pid"
    exit 1
  fi
  if ready; then
    print "CoverSay hazır: $address/#work"
    [[ "${COVERSAY_NO_BROWSER:-0}" == 1 ]] || open "$address/#work"
    wait "$server_pid"
    exit $?
  fi
  sleep .2
done
print "CoverSay $address adresinde başlatılamadı."
exit 1
