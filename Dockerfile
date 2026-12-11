FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev

FROM base AS capture
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
RUN npx --no-install playwright install --with-deps chromium \
    && npm install --global designlang@13.4.1 \
    && designlang install-browser
COPY . .
USER node
CMD ["node", "--import", "tsx", "demo/worker.ts", "capture"]

FROM base AS app
ENV NODE_ENV=production SECTION_LIBRARY_REVISION_ID=local PORT=8080
COPY . .
RUN npm run build:demo
USER node
EXPOSE 8080
CMD ["node", "--import", "tsx", "demo/server.ts"]
