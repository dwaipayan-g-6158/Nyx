# Notices

This project includes third-party materials.

## OpenClaw Pixel Lobster Icon

`assets/icons/agents/openclaw.svg` is adapted from OpenClaw's
`docs/assets/pixel-lobster.svg`.

OpenClaw is licensed under the MIT License:

MIT License

Copyright (c) 2025 Peter Steinberger

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Bundled pets

The starter pets under `themes/<slug>/` (sources in `assets/source/pets/<slug>/`)
are Codex pet packages downloaded from the Petdex gallery on 2026-12-17 and
converted with `scripts/make-pet-atlas.cjs theme`. Each remains the work of its
submitter; Petdex lists no licence for them.

- `red-panda`: "Red Panda" by pp33pant, https://petdex.dev/pets/red-panda (package https://assets.petdex.dev/pets/red-panda-92e0542b04d2/zip.zip), fetched 2026-12-17.
- `codex-frog`: "Codex Frog" by Maneesh K., https://petdex.dev/pets/codex-frog (package https://assets.petdex.dev/pets/codex-frog-ca728cf95091/zip.zip), fetched 2026-12-17.
- `prompt-penguin`: "Prompt Penguin" by railly, https://petdex.dev/pets/prompt-penguin (package https://assets.petdex.dev/curated/prompt-penguin/prompt-penguin.zip), fetched 2026-12-17.
- `byte-bunny`: "Byte Bunny" by railly, https://petdex.dev/pets/byte-bunny (package https://assets.petdex.dev/curated/byte-bunny/byte-bunny.zip), fetched 2026-12-17.

## Nyx

Nyx is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0-only). The source code is available from the place where you downloaded Nyx. The full notice list is in NOTICE.md at the repository root; its third-party sections are repeated below so they ship with the app.

## Third-party components

### llama.cpp

The sidecar embeds [`llama-server`](https://github.com/ggml-org/llama.cpp)
(MIT License, © 2023 Georgi Gerganov and llama.cpp contributors).
MiniCPM5 tokenizer support landed upstream in
[PR #23384](https://github.com/ggml-org/llama.cpp/pull/23384), and the
sources are included as a git submodule at `llama.cpp/`, pinned to the
official [`ggml-org/llama.cpp` b9371 release](https://github.com/ggml-org/llama.cpp/releases/tag/b9371).
See [.gitmodules](.gitmodules) for the URL and
[minicpm-sidecar/README.md](minicpm-sidecar/README.md#official-llamacpp-release)
for the build notes.

### MiniCPM model weights

This project loads weights distributed by
[OpenBMB/MiniCPM](https://github.com/OpenBMB/MiniCPM). Model weights are
NOT bundled with this repository; users download GGUF files at first
launch via the in-app onboarding wizard. Use of the weights is governed
by OpenBMB's published model license.

### NekoQA-30K fine-tuning dataset

The bundled neko-style LoRA adapter in
[`adapters/lora_nekoqa_v2_fixedbase_adapter_20260524_0959/`](adapters/lora_nekoqa_v2_fixedbase_adapter_20260524_0959/)
was fine-tuned using the **neko30k** dataset
([liumindmind/NekoQA-30K](https://huggingface.co/datasets/liumindmind/NekoQA-30K)),
a Hugging Face text dataset with 30,834 cat-girl QA samples. The Hugging
Face dataset card lists the dataset license as Apache-2.0.


### Python gateway dependencies

The FastAPI gateway depends on, among others, `fastapi`, `uvicorn`,
`httpx`, and `huggingface_hub`. See
[minicpm-sidecar/pyproject.toml](minicpm-sidecar/pyproject.toml) and
the generated `uv.lock` for the full transitive set and licenses.

### Speech recognition

Dictation and call briefs use [whisper.cpp](https://github.com/ggml-org/whisper.cpp)
(`whisper-server`, MIT License, © The ggml authors), built from the
`v1.9.6` tag in CI and packaged with the installer, with the Whisper base
model in whisper.cpp's `ggml-base-q5_1.bin` conversion
([ggerganov/whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp)).
The Whisper model was released by OpenAI under the MIT License. The model file
is not bundled; Nyx downloads it from Hugging Face the first time it is needed.

### Spoken replies (Kokoro voices)

The optional local voices use [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx)
0.6.1 (MIT License, © 2025 thewh1teagle) with ONNX Runtime (MIT), NumPy (BSD-3-Clause
and others), `phonemizer` (GPL-3.0-or-later) and eSpeak NG, loaded through
`espeakng-loader` (eSpeak NG is GPL-3.0-or-later). The model files
`kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` come from the kokoro-onnx
`model-files-v1.0` release; the underlying Kokoro-82M model is published under
the Apache License 2.0. They are not bundled: Nyx downloads them from GitHub
when you choose **Install local voices**, and checks their SHA-256 sums.

### Semantic recall model

Memory recall uses all-MiniLM-L6-v2 (Sentence Transformers), in the quantized
ONNX conversion by Xenova, under the Apache License 2.0. It is bundled with the
installer. See [minicpm-sidecar/NOTICE-minilm.txt](minicpm-sidecar/NOTICE-minilm.txt).

### Document reading

The gateway reads PDFs with `pypdf` (BSD-3-Clause) and Word and Excel files with
`defusedxml` (Python Software Foundation License). Images are read with the
text recognition built into Windows.

### Nyx 2.0 windows (`clawd-on-desk/nyx-ui/`)

The React windows are built with the following packages. Versions are those
in `clawd-on-desk/nyx-ui/package.json` and `package-lock.json`.

| Package | Licence |
| --- | --- |
| react, react-dom | MIT |
| radix-ui | MIT |
| cmdk | MIT |
| sonner | MIT |
| react-markdown, remark-gfm | MIT |
| lowlight | MIT |
| highlight.js | BSD-3-Clause |
| lucide-react | ISC |
| class-variance-authority | Apache-2.0 |
| cn | MIT |
| tw-animate-css | MIT |
| tailwindcss, @tailwindcss/vite | MIT |

The components in `clawd-on-desk/nyx-ui/src/components/ui/` are copied from
[shadcn/ui](https://ui.shadcn.com) (MIT License, © 2023 shadcn) and adapted.
The windows use the system font Segoe UI Variable; no font is bundled.

### Calendar parsing

The Zoho Calendar meeting reminders read the calendar feed with [ical.js](https://github.com/kewisch/ical.js) 2.2.1 (Mozilla Public License 2.0), used unmodified.

### Build and test tooling

These are used to build and check Nyx and are not part of the installed app:
vite, vitest, jsdom, @vitejs/plugin-react, @testing-library/react, @testing-library/user-event,
@testing-library/jest-dom (all MIT), typescript (Apache-2.0), axe-core 4.14.1
(Mozilla Public License 2.0, used unmodified by the accessibility check), and,
in `scripts/nyx-capture/`, playwright-core (Apache-2.0), pixelmatch (ISC) and
pngjs (MIT). The Electron host uses electron, electron-builder,
http-proxy-agent, https-proxy-agent, socks-proxy-agent, htmlparser2, koffi and ws
(all MIT); see `clawd-on-desk/package.json`.

---

## Pets

The default pet, **Cyber Cat** (`clawd-on-desk/themes/cybercat/`), and the pets
**Calico** (`calico`), **Cloudling** (`cloudling`) and **Hamster** (`hamster`)
were in the 0.19.2 sources this repository started from. Their theme files name
rullerzhou (Calico), stlabslogo (Cloudling) and rullerzhou-afk (Hamster) as the
authors; the Cyber Cat theme file records no author. The vendored project's
artwork is not covered by its source-code licence: `clawd-on-desk/assets/LICENSE`
reserves all rights for the artwork, names the Calico cat as copyright 2026 rullerzhou-afk,
says third-party artists keep their copyright, and allows only personal use of the
application as distributed by the project; the upstream release notes
(`clawd-on-desk/docs/releases/release-v0.6.3.md`) say its artwork notice also covers
the bundled theme assets, including Cloudling. This repository has no separate
licence text for the Cyber Cat and Hamster artwork, so check with their authors
before redistributing them outside Nyx.
`clawd-on-desk/themes/template/` is the empty theme skeleton for authors.

Pip (`pip`) was drawn in code for Nyx (`clawd-on-desk/src/nyx-pet-rig.js`) and uses no outside artwork. The jointed pets in `clawd-on-desk/src/nyx-pet-skins.js` were drawn in code for Nyx too: `calico-fluid`, `cloudling-fluid` and `cybercat-fluid` after the themes of those names (Cloudling Fluid keeps that theme's cloud outline), `dream-girl-fluid` and `sporty-split-fluid` as cartoon characters that show no real person. The presences (`vigil`, `quorum`, `choir`, `null`, `shroud`, `ichor`, `thorn`, `maw`, `helio`, `tempest`, `tide`, `refrain`, `medusa`, `rime`, `relief`) are drawn by code written for Nyx (`clawd-on-desk/src/nyx-presence.js`, `clawd-on-desk/src/nyx-presences/`) and use no outside artwork.

Four starter pets were added for Nyx 2.0: `red-panda` (Red Panda, by pp33pant),
`codex-frog` (Codex Frog, by Maneesh K.), `prompt-penguin` (Prompt Penguin, by
railly) and `byte-bunny` (Byte Bunny, by railly). They are Codex pet packages
from the [Petdex](https://petdex.dev) gallery, converted for Nyx. Each remains the
work of its submitter, and Petdex lists no licence for them. The source packages
are in `clawd-on-desk/assets/source/pets/`, and the full attribution with package
links is in [`clawd-on-desk/NOTICE.md`](clawd-on-desk/NOTICE.md) under "Bundled pets".

Pets you install from the Petdex gallery are downloaded to your PC when you choose
them and stay the work of their authors. The original Nyx pet is not included in this
release.
