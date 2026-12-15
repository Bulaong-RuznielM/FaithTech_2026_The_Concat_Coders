# Production image for Bayanihan Church Admin.
# Build context: church-admin/  (docker build -t bayanihan-church-admin .)
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production \
    APP_ENV=production \
    PORT=3000 \
    DB_FILE=/data/church.db

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Persistent data lives on the /data volume (see docker-compose.yml).
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || exit 1

CMD ["node", "server/app.js"]
