# Velvet Journal v2.2 — Multi-Stage Production Container (Node 24 + Persistent SQLite)
FROM node:24-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
RUN npm run check && npm run build

FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3456
ENV DIARY_DATA_DIR=/var/lib/velvet-journal/data
ENV DIARY_UPLOADS_DIR=/var/lib/velvet-journal/uploads

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force && chown -R node:node /app/node_modules
COPY --chown=node:node --from=builder /app/dist ./dist
COPY --chown=node:node server ./server

RUN mkdir -p /var/lib/velvet-journal/data /var/lib/velvet-journal/uploads \
  && chown -R node:node /var/lib/velvet-journal

USER node
EXPOSE 3456
VOLUME ["/var/lib/velvet-journal"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3456) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
