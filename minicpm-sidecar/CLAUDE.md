# minicpm-sidecar

FastAPI gateway (`gateway/`) in front of llama.cpp's `llama-server`. The Electron host runs it as `python -m gateway` from source in dev, or as the frozen `minicpm-sidecar.exe` when packaged. Nyx modules: `whisper_client.py` (whisper-server for voice input), `neural_voice.py` (Kokoro, ONNX Runtime in a separate worker), `semantic.py` (MiniLM recall), `documents.py` (bounded file previews), `cloud.py` (Claude as the first chat engine: config, health, cooldown and fallback; `/api/chat` routing lives in `server.py`).

## Commands (run here)

- `uv sync` builds `.venv` with uv's Python 3.11 (`requires-python>=3.10,<3.13`).
- `uv run pytest -q` takes about 2 minutes (384 pass, 5 skip; 105 to 141 s measured on 2026-12-18). `test_adapter_endpoints.py` tests take about 10 s each; run one file or `-k <name>` while iterating.
- Gateway on a spare port: `uv run python -m gateway --port 18790 --model <gguf-or-dir> --threads 2 --gpu-layers 0`, then `curl http://127.0.0.1:18790/api/health`. It finds `llama-server` in `bin/win-x64/`, which `nyx-dev setup` fills. Its `llama-server` takes the first free port from 18766, so it can run beside Nyx.
- Stop it with Ctrl+C. A hard kill leaves its `llama-server` running (the next `nyx-dev start` clears leftovers from this checkout).

## Environment variables

Host side: `MINICPM_SIDECAR_DIR` (gateway source folder), `MINICPM_PYTHON` (interpreter to spawn), `MINICPM_SIDECAR_BIN` (frozen exe override), `MINICPM_FORCE_ONBOARDING`, `MINICPM_BACKEND` (skips onboarding), `MINICPM_MODEL_DIR` (models folder; the gateway reads it too).

Gateway side: `MINICPM_HOST`, `MINICPM_PORT`, `MINICPM_MODEL_DIR` / `MINICPM_MODEL`, `MINICPM_CTX`, `MINICPM_THREADS`, `MINICPM_GPU_LAYERS`, `MINICPM_DEVICE` (auto, cpu or vulkan), `MINICPM_LLAMA_SERVER`, `MINICPM_WHISPER_SERVER`, `MINICPM_WHISPER_MODEL` / `MINICPM_WHISPER_MODEL_FILE`, `MINICPM_ADAPTER_DIR`, `MINICPM_ACTIVE_ADAPTER`, `MINICPM_LOG_DIR`, `MINICPM_PARENT_PID` (the gateway exits when that process dies), `MINICPM_UPDATE_SOURCE`, `NYX_GATEWAY_TOKEN` (the per-run token the host sends as `X-Nyx-Token`; without it the gateway never uses Claude and `/api/cloud/config` and `/api/cloud/test` answer 403).

## Rules

- No torch, transformers or peft. All model compute runs inside `llama-server` or ONNX Runtime; `build/gateway.spec` excludes the heavy ML stacks.
- PyInstaller follows static imports. A module imported lazily or dynamically, and every data file or dynamic library a new dependency needs, must be listed in `build/gateway.spec` (`hidden`, `datas`, `binaries`). Unit tests cannot see a missing entry: only CI's packaged smokes (`preview-mac.yml` Windows job: document reader, Kokoro, semantic recall, CPU benchmark, call brief, Claude SDK import: `/api/cloud/test` with a fake key must answer `ok` false with `auth`, `network`, `timeout`, `rate_limit`, `overloaded` or `server`, never `sdk`) fail, and they take 5–7 minutes.
- `anthropic` is imported lazily, inside functions in `gateway/cloud.py`, never at module level: the gateway must still start and answer from the local model when the SDK is missing from a build. PyInstaller still finds an `import anthropic` inside a function, so it has no `gateway.spec` entry; the CI check above is what proves it.
- Keep a frozen `bin/win-x64/minicpm-sidecar.exe` out of dev checkouts; the host prefers it over this source.
- `GET /api/cloud/proof?nonce=<16 to 64 lower-case hex characters>` is deliberately unauthenticated, unlike `/api/cloud/config` and `/api/cloud/test`. It returns `HMAC-SHA256(token, "nyx-gateway-proof-v1:" + nonce)` as hex, which proves the gateway holds the token. The host's cloud code (`src/nyx-ui-cloud.js`) sends the key, and its token-carrying calls to `/api/cloud/config` and `/api/cloud/test`, only after that proof verifies. Chat requests do not wait for it: the chat window takes the token over IPC and sends it with the chat text to whatever listens on `127.0.0.1:18765`, a known limit (the token does not reveal the saved key). Both guarded routes also check the key's shape (`sk-ant-`, then non-space printable ASCII, 20 to 300 characters once trimmed), the same rule as `isValidKey` in `clawd-on-desk/src/nyx-cloud-key.js`.
