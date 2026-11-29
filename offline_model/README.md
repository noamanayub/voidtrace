# VoidTrace Offline Model Integration

This directory (`d:\JailBreak\offline_model`) stores offline models and weights used for local execution.

## Configured Offline Models
- **Chat / Agent Model**: `iamherebefore/anything-1` (`ollama run iamherebefore/anything-1`)
- **OCR / Document Vision Model**: `glm-ocr` (0.9B, fast Markdown + table + LaTeX OCR for scanned PDFs and uploaded images; install via `install_ocr_model.bat`)
- **OpenAI Compatible Endpoint**: `http://127.0.0.1:11434/v1`
- **Native Endpoint**: `http://127.0.0.1:11434/api/tags`
- **Storage Target**: All blobs, manifests, and weights are stored directly in this directory by setting `OLLAMA_MODELS=d:\JailBreak\offline_model`.

## Automatic Offline Failover
Whenever online API keys are exhausted, rate-limited, expired, or unavailable:
1. VoidTrace's provider auto-switch engine (`src/lib/providers.ts`) automatically detects the failure across all configured online API keys.
2. The system triggers an in-chat switch alert:
   > *All online provider keys exhausted; auto-switched to offline local model.*
3. VoidTrace routes the prompt directly to `http://127.0.0.1:11434/v1` targeting `iamherebefore/anything-1`.

## Quick Start
To launch the offline model runner directly from this folder:
- Double click `run_offline_model.bat` or run:
  ```powershell
  .\setup_offline.ps1
  ```
- Or run in terminal:
  ```powershell
  $env:OLLAMA_MODELS="d:\JailBreak\offline_model"
  ollama run iamherebefore/anything-1
  ```
