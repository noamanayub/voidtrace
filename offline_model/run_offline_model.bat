@echo off
setlocal
echo ========================================================
echo VoidTrace Offline Model Runner: iamherebefore/anything-1:3b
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

echo [*] Ollama binary: %OLLAMA_BIN%
echo [*] Offline models directory: %OLLAMA_MODELS%
echo [*] Running iamherebefore/anything-1:3b ...
"%OLLAMA_BIN%" run iamherebefore/anything-1:3b
pause
