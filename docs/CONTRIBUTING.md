# Contributing to VoidTrace

Thanks for your interest in contributing! This project is licensed under AGPL-3.0.

## Getting Started

1. Fork the repo
2. Clone your fork: `git clone https://github.com/<you>/voidtrace.git`
3. Install dependencies: `npm install`
4. For the API server, copy `.env.example` to `.env` and fill in what you need (all optional)
5. Start the desktop app: `npm run electron` (or `npm run dev` for the browser only)
6. Before a PR, run the type checks and self-checks listed in the main [README](../README.md#checks)

## Development

- **Frontend:** Next.js + React + TypeScript in `frontend/` (shared logic in `shared/`, prompts in `agent/`)
- **API proxy:** Express server in `backend/src/server.ts`
- **Desktop app:** Electron in `desktop/` (starts Ollama and provides the agent tools)
- **Docker:** `backend/Dockerfile`, `frontend/Dockerfile` and `docker-compose.yml` (build from repo root)

## Pull Requests

1. Create a feature branch: `git checkout -b feat/my-feature`
2. Make your changes and test locally
3. Commit with clear messages (e.g. `fix: resolve CORS on /chat endpoint`)
4. Push and open a PR against `main`

## Guidelines

- Keep PRs focused — one feature or fix per PR
- Don't commit API keys, secrets, or credentials
- Test your changes before opening a PR
- Be respectful in discussions

## Reporting Issues

Open a GitHub issue with:
- Steps to reproduce
- Expected vs actual behavior
- Browser/OS info if relevant

## License

By contributing, you agree that your contributions will be licensed under the AGPL-3.0 license.
