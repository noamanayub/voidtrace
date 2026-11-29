@echo off
setlocal
echo ========================================================
echo VoidTrace Offline OCR Model Installer: glm-ocr (0.9B)
echo Storage Directory: %~dp0
echo ========================================================

set "OLLAMA_MODELS=%~dp0"
set "OLLAMA_HOST=127.0.0.1:11434"

if exist "%~dp0ollama\ollama.exe" (
    set "OLLAMA_BIN=%~dp0ollama\ollama.exe"
) else if exist "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" (
    set "OLLAMA_BIN=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
) else (
    set "OLLAMA_BIN=ollama"
)

echo [*] Pulling lightweight OCR model (glm-ocr, 0.9B) into %OLLAMA_MODELS% ...
"%OLLAMA_BIN%" pull glm-ocr
echo [*] Done! Uploaded images and scanned PDFs will now use glm-ocr automatically.
pause
