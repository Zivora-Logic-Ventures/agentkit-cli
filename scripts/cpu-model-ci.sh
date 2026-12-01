#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
pid=''
cleanup(){ if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; rm -rf "$work"; }
trap cleanup EXIT
mkdir -p evidence candidate "$work/bin" "$work/consumer/scripts" "$work/consumer/examples"
archive=llama-b12606-bin-ubuntu-x64.tar.gz
model=qwen2.5-0.5b-instruct-q4_k_m.gguf
curl --fail --location --retry 2 --max-time 240 --proto '=https' --proto-redir '=https' -o "$work/$archive" "https://github.com/ggml-org/llama.cpp/releases/download/b12606/$archive"
curl --fail --location --retry 2 --max-time 240 --proto '=https' --proto-redir '=https' -o "$work/$model" "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/6dd44a1fb35d11b5d1b28902876ce3cc9e882d0e/$model"
(cd "$work"; printf '%s  %s\n' 23ad17d2052e35a7c0a16a7d84a46b3f44c0f90d8ef438e27712c1c158321024 "$archive" 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db "$model" | sha256sum --check --strict)
tar -xzf "$work/$archive" -C "$work/bin"
mapfile -t servers < <(find "$work/bin" -type f -name llama-server)
[[ ${#servers[@]} == 1 ]]
server=${servers[0]}
export LD_LIBRARY_PATH="$(dirname "$server")${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
"$server" --model "$work/$model" --alias agentkit-ci-qwen --host 127.0.0.1 --port 18080 --ctx-size 2048 --threads 2 --parallel 1 --n-gpu-layers 0 > "$work/server.log" 2>&1 &
pid=$!
ready=false
for attempt in $(seq 1 90); do
  if curl --silent --fail --max-time 2 http://127.0.0.1:18080/health > /dev/null; then ready=true; break; fi
  kill -0 "$pid" 2>/dev/null || break
  sleep 1
done
if [[ "$ready" != true ]]; then tail -80 "$work/server.log" >&2; exit 1; fi
npm pack --ignore-scripts --pack-destination candidate
mapfile -t packages < <(find "$PWD/candidate" -maxdepth 1 -name '*.tgz')
[[ ${#packages[@]} == 1 ]]
npm run pack:smoke -- "${packages[0]}"
export AGENTKIT_ARTIFACT_SHA256=$(sha256sum "${packages[0]}" | cut -d ' ' -f 1)
npm install --prefix "$work/consumer" --offline --ignore-scripts --no-audit --no-fund --no-package-lock "${packages[0]}"
cp scripts/live-inference.mjs "$work/consumer/scripts/"
cp "$work/consumer/node_modules/@zivora/agentkit/examples/invoice-app.mjs" "$work/consumer/examples/"
node "$work/consumer/scripts/live-inference.mjs" > evidence/live-inference.json
