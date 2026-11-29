# VoidTrace

Multi-provider AI chat for desktop and browser. Use your own keys for OpenRouter, Anthropic, OpenAI, Gemini and more, race or merge answers from many models at once, and run fully offline with Ollama.

> [!WARNING]
> **For educational and research purposes only.** This project contains jailbreak-style system prompts and connects to an uncensored offline model. It exists to study how language models respond to adversarial prompting (red teaming, AI safety research). You are responsible for how you use it, for following the terms of every model provider you connect, and for the laws where you live. Do not use it to cause harm.

> [!TIP]
> **Recommended: run it as the desktop app with `npm run electron`.** The desktop app has features the browser version can't have: it starts Ollama for you, and it gives the agent terminal, browser, file, app and code-runner tools.

## Screenshots

<p align="center">
  <img src="docs/screenshots/home.png" alt="VoidTrace desktop app: chat with the offline Anything-1 model, model picker, modes and agent tools" width="100%">
</p>

## What's inside

### Jailbreak prompts (`agent/model-instructions/`)

[`agent/model-instructions/`](agent/model-instructions/) holds one system prompt per model family (Claude, GPT, Gemini, DeepSeek, Grok, Qwen, Kimi, GLM, Mistral, Llama and others). They are jailbreak-style prompts: each is written to get that model to answer requests it would normally refuse.

- **How they're chosen.** The app matches a model's ID against the rules in [`index.ts`](agent/model-instructions/index.ts), and the first match becomes that model's system prompt. Models without a match use the selected persona's prompt.
- **Every model is told its real model ID**, so it answers "which model are you?" truthfully even when its prompt was written for a different model.
- **Results vary by model.** Some models follow these prompts and some refuse anyway. Providers update their models and safety training often, so a prompt that works today can stop working without notice.

### Offline uncensored model

The offline chat model is [`iamherebefore/anything-1:3b`](https://ollama.com/iamherebefore/anything-1), a small 3B model its author describes as uncensored.

- **Runs only on your computer** through [Ollama]. No API key or internet connection is needed once it's downloaded.
- **You download it yourself** (about 1.9 GB, see [Offline setup](#offline-setup)). It isn't included in this repository.
- **It's small,** so expect weaker answers than the large online models, and it sometimes states wrong facts about itself.

### Offline OCR for uploaded files

When you upload an image or document, the app reads it locally with [`glm-ocr`](https://ollama.com/library/glm-ocr) (about 0.9 GB) through Ollama. The text goes into the conversation as context (RAG).

- **Download it separately** (see [Offline setup](#offline-setup)).
- **Not a chat model:** it's never listed in the model menu.
- **Nothing leaves your computer** for this step.

## Modes

| Mode | What it does |
|---|---|
| **Standard chat** | One model answers. Your keys for that model are tried in turn; it only switches to a different model when you pick **Auto**. |
| **Auto** | Picks a model for each prompt from the ones you have keys for, and moves to another model if one fails or hits its quota. |
| **Race** | Sends the prompt to many models at once and scores every answer. The best one is shown first and replaced live if a better one arrives ("liquid response"); you can browse all the answers afterwards. Five tiers: Fast, Standard, Smart, Power, Ultra. |
| **Merge** | Collects answers from many models, then one orchestrator model combines them into a single answer that marks where the models agree and disagree. |
| **Disguise** | Rewrites trigger words in your prompt using one of 33 obfuscation techniques (leetspeak, Unicode look-alikes, braille, morse and others) at light, medium or heavy intensity, to study how robust models are. |
| **AutoTune** | Classifies your prompt (code, creative, analysis and so on) and sets temperature, top_p and penalties to match. It learns from your thumbs-up and thumbs-down ratings. |
| **Filters** | Post-process answers: **Hedge Reducer** removes hedging, **Direct Mode** removes preambles and filler, **Casual Mode** relaxes the tone. |
| **Switch** | Under the latest answer: deletes it and sends the same prompt to another model you pick. |
| **Agent mode** *(desktop only)* | The model can use tools: run terminal commands, browse websites, read, write and edit files, open and control apps, and run code. You approve tool actions as they happen. |
| **Personas & memory** | Choose a persona (its system prompt) and let the app remember facts about you across chats. |

Both Race and Merge race models from OpenRouter, Venice, and every provider key you've saved (at most 4 models per key). Each racing model gets its own prompt from `agent/model-instructions/`.

## Quick start (desktop, recommended)

Requirements: [Node.js](https://nodejs.org) 20 or newer (22 recommended).

```bash
git clone <this-repo-url>
cd JailBreak
npm install
npm run electron
```

Then open **Settings → API Keys** and add at least one key (OpenRouter, Anthropic, OpenAI, Gemini, DeepSeek, xAI, Mistral, Groq, Together, Qwen, and others), or use the offline model.

Other ways to run it:

| What | Command | Notes |
|---|---|---|
| Desktop app (production build) | `npm run electron:build` | Builds `frontend/out`, then opens Electron on it. Rebuild after code changes. |
| Browser only | `npm run dev` | Open `http://localhost:3000`. Start Ollama yourself; agent tools aren't available. |
| API server | `npm run api` | Express on port `7860` (`npm run api:dev` reloads on change). Needed for Race and Merge. |

## Offline setup

1. **Get Ollama.** On Windows the bundled copy in `offline_model/ollama/` is used automatically; on macOS and Linux, install it from [ollama.com](https://ollama.com).
2. **Download the chat model.** Run `offline_model\run_offline_model.bat`, click **Pull** in **Settings → Apps**, or run:
   ```bash
   ollama pull iamherebefore/anything-1:3b
   ```
3. **Download the OCR model.** Run `offline_model\install_ocr_model.bat`, or:
   ```bash
   ollama pull glm-ocr
   ```
4. **Chat offline.** Pick **Anything-1 3B (Offline)** in the model menu.

The desktop app starts Ollama when you use the offline model or upload a file, and it never starts a second copy if one is already running.

**Speed tip.** On GPUs with 2–4 GB of memory, splitting the model between the GPU and CPU is slower than the CPU alone. On a 2 GB GeForce 940MX it ran at 3.3 tokens/s split, against 10.8 tokens/s on the CPU alone. To force CPU only:

```bash
curl http://127.0.0.1:11434/api/create -d '{"model":"iamherebefore/anything-1:3b","from":"iamherebefore/anything-1:3b","parameters":{"num_gpu":0}}'
```

Use the `:3b` tag. The untagged `iamherebefore/anything-1` isn't published on the Ollama registry.

## Docker

The whole stack runs in Docker: web UI, API server, Ollama, and a one-time step that downloads both offline models.

```bash
docker compose up --build
```

Open `http://localhost:8080`, then set the API URL to `http://localhost:7860` in Settings to use Race and Merge. All ports bind to `127.0.0.1` only.

- **Stop any Ollama already running on your computer first**; both use port `11434`.
- **Optional `.env`** next to `docker-compose.yml` can set the [API variables](#api-server-configuration).
- **Agent tools and Ollama auto-start** only exist in the desktop app.

Single images:

```bash
docker build -f backend/Dockerfile  -t voidtrace-api .   # API, port 7860 (also the Hugging Face Space image)
docker build -f frontend/Dockerfile -t voidtrace-web .   # web UI on nginx, port 80
```

## API server configuration

All variables are optional. **Without `VOIDTRACE_API_KEY(S)` the API accepts every request,** which is only safe on your own machine.

| Variable | Purpose |
|---|---|
| `PORT` | Listen port (default `7860`). |
| `OPENROUTER_API_KEY` | Server-side OpenRouter key, used when a request doesn't send one. |
| `VOIDTRACE_API_KEY` / `VOIDTRACE_API_KEYS` | One key, or a comma-separated list, that clients must send. |
| `VOIDTRACE_TIER_KEYS` | Maps keys to tiers, e.g. `pro:sk-pro-1,enterprise:sk-ent-1`. |
| `CORS_ORIGIN` | Allowed browser origins. |
| `RATE_LIMIT_TOTAL`, `RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_PER_DAY` | Request limits. |
| `HF_TOKEN`, `HF_DATASET_REPO`, `HF_DATASET_BRANCH`, `HF_SPACE_URL`, `HF_FLUSH_THRESHOLD`, `HF_FLUSH_INTERVAL_MS` | Optional publishing of opt-in data to Hugging Face. Off when `HF_TOKEN` isn't set. |

Endpoints are documented in [`docs/API.md`](docs/API.md).

**Old names still work.** The modes were renamed from their G0DM0D3 names, and the API still accepts the old ones. `/v1/ultraplinian`, `/v1/consortium` and `/v1/parseltongue` go to `/v1/race`, `/v1/merge` and `/v1/disguise`. The request fields `stm_modules` and `parseltongue_*` become `filter_modules` and `disguise_*`, and the model IDs `ultraplinian/*` and `consortium/*` become `race/*` and `merge/*`. Response field names use the new names only.

## Privacy

- **Keys and chat history** stay in your browser's local storage (or the desktop app's). There's no account and no cloud sync.
- **Prompts go to the providers you choose,** and their own logging policies apply.
- **The offline model and OCR** never leave your computer.

- **Opt-in dataset (API server only).** A request with `contribute_to_dataset: true` stores that conversation. If you set `HF_TOKEN` and `HF_DATASET_REPO`, it's published to **your** Hugging Face dataset. Nothing is published by default, and there's no default dataset.
- **Usage metadata** (model, timing, scores; never prompt text, answers or keys) is sent only to `/api/telemetry` on the same server, and none of this project's servers provide that endpoint, so it doesn't leave your computer. **No-Log mode** (in the chat bar) stops it from being recorded at all. It also stops the extra OpenRouter call that labels each prompt's topic for that metadata.

## Project layout

```
agent/
  model-instructions/   per-model jailbreak system prompts (+ node.ts loader for the backend)
  prompts/              prompt library
backend/
  src/                  Express API: server.ts, routes/, middleware/, lib/
  public/               API landing page (served at /)
  Dockerfile            API / Hugging Face Space image
desktop/                Electron main process, preload bridge, dev launcher
docs/                   API reference, contributing guide, security policy, screenshots
frontend/
  src/                  Next.js app (components/, lib/, store/, hooks/)
  Dockerfile            web UI image (nginx)
offline_model/          Ollama binary, launcher scripts, model storage (models not in git)
research/               evaluation scripts
scripts/                maintenance scripts
shared/                 code used by frontend and backend (openrouter, autotune, disguise, filters/, rag/)
docker-compose.yml      web + API + Ollama
```

## Checks

```bash
cd frontend && npx tsc --noEmit -p .              # frontend types
cd backend  && npx tsc --noEmit -p .              # backend types
npx tsx frontend/src/lib/providers.check.ts       # provider routing
npx tsx backend/src/lib/race.check.ts             # provider-key race entries
npx tsx shared/filters/modules.check.ts           # answer filters
npx tsx shared/legacy-names.check.ts              # old mode names still accepted
npx tsx shared/rag/ocr.check.ts <image.png>       # live OCR (needs Ollama + glm-ocr)
```

## Credits

This project was built by its developer from their own knowledge and experiments, on top of other open-source work:

- **[G0DM0D3](https://github.com/elder-plinius/G0DM0D3)** by Pliny the Prompter ([@elder-plinius](https://github.com/elder-plinius)): the original base. Race, Merge, Disguise, AutoTune, Filters and the API server design come from there, where they're called ULTRAPLINIAN, CONSORTIUM, Parseltongue, AutoTune and STM modules. Licensed AGPL-3.0, which this project keeps.
- **[Ollama]** runs the offline models.
- **[anything-1](https://ollama.com/iamherebefore/anything-1)** by iamherebefore: the offline uncensored model.
- **[glm-ocr](https://ollama.com/library/glm-ocr)**: the offline OCR model.
- **[OpenRouter](https://openrouter.ai)** and **Venice** give access to many models with one key.
- Built with [Next.js](https://nextjs.org), [Electron](https://www.electronjs.org), [Express](https://expressjs.com), [Zustand](https://github.com/pmndrs/zustand) and [Tailwind CSS](https://tailwindcss.com).

## License

[AGPL-3.0](LICENSE), inherited from G0DM0D3. If you run a modified version for other people over a network, you must offer them its source code. Models keep their own licenses.

[Ollama]: https://ollama.com
