# API server (also the Hugging Face Space). Build from the repo root so shared/ and agent/ are included:
#   docker build -f backend/Dockerfile -t voidtrace-api .
# For a Docker Space, push this repo with this file copied to the Space root as "Dockerfile".
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY backend ./backend
COPY shared ./shared
COPY agent ./agent
ENV PORT=7860
EXPOSE 7860
CMD ["npx", "tsx", "backend/src/server.ts"]
