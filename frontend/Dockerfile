# Web UI: static Next.js export served by nginx. Build from the repo root so shared/ and agent/ are included:
#   docker build -f frontend/Dockerfile -t voidtrace-web .
FROM node:22-slim AS build
WORKDIR /app
# Electron is a dev dependency of the desktop app; the web image never needs its binary.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY frontend ./frontend
COPY shared ./shared
COPY agent ./agent
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/frontend/out /usr/share/nginx/html
EXPOSE 80
