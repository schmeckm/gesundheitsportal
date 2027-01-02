# Stufe 1: React-Oberfläche bauen (Vite, Ergebnis in /app/dist). Hängt nicht vom Prozessor ab, läuft deshalb immer auf dem des Bau-Rechners.
FROM --platform=$BUILDPLATFORM node:24-alpine AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Stufe 2: Pakete des Servers. Die Build-Werkzeuge (falls für better-sqlite3 kein fertiges Binary passt) bleiben in dieser Stufe.
FROM node:24-alpine AS deps
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
# Danach nur entfernen, was zur Laufzeit niemand liest: der Quelltext von SQLite
RUN npm ci --omit=dev && rm -rf node_modules/better-sqlite3/deps node_modules/better-sqlite3/src

# Stufe 3: Laufzeit-Image mit Express-Server
FROM node:24-alpine AS portal
WORKDIR /app
# npm braucht das fertige Portal nicht. Weniger Programme heisst weniger Schwachstellen.
# Das Basis-Image hinkt bei Sicherheits-Updates von Alpine manchmal hinterher, deshalb zuerst upgrade.
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*
# Datenverzeichnis, dem Node-Benutzer gehörend (named volume übernimmt die Rechte)
RUN mkdir -p /data && chown node:node /data

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY public ./public
COPY --from=client /app/dist ./dist
USER node

ENV NODE_ENV=production DB_PATH=/data/health.db SCAN_DIR=/data/scans PORTAL_USER=node
EXPOSE 3000
# Nur ob der Prozess antwortet. Ob auch die Daten erreichbar sind, sagt /readyz.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD wget -qO /dev/null "http://127.0.0.1:${PORT:-3000}/healthz" || exit 1
# Datum und Kennung des Codes, setzt update.ps1. Steht so weit unten, damit die Schritte darüber im Zwischenspeicher bleiben.
ARG PORTAL_STAND=
ENV PORTAL_STAND=$PORTAL_STAND
CMD ["node", "src/server.js"]

# Stufe 4: dasselbe Image mit restic, für den Backup-Dienst
FROM restic/restic:0.20.0 AS restic

FROM portal AS backup
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
HEALTHCHECK NONE
ENTRYPOINT ["node", "src/backup.js"]
CMD []

# Ohne --target, etwa bei Railway, muss die letzte Stufe das Portal sein.
# Compose bleibt bei target: portal und target: backup.
FROM portal AS railway
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
CMD ["node", "src/single.js"]
