# Stufe 1: React-Oberfläche bauen (Vite, Ergebnis in /app/dist)
FROM node:22-alpine AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Stufe 2: Laufzeit-Image mit Express-Server
FROM node:22-alpine AS portal
WORKDIR /app

# Build-Werkzeuge für better-sqlite3, falls kein Prebuild passt
RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json ./
# Scheitert die Installation, muss der Build abbrechen. Nur das Aufräumen danach darf fehlschlagen.
RUN npm ci --omit=dev && (apk del python3 make g++ || true)

COPY src ./src
COPY public ./public
COPY --from=client /app/dist ./dist

# Datenverzeichnis, dem Node-Benutzer gehörend (named volume übernimmt die Rechte)
RUN mkdir -p /data && chown node:node /data
USER node

ENV NODE_ENV=production DB_PATH=/data/health.db SCAN_DIR=/data/scans
EXPOSE 3000
# Datum und Kennung des Codes, setzt update.ps1. Steht so weit unten, damit die Schritte darüber im Zwischenspeicher bleiben.
ARG PORTAL_STAND=
ENV PORTAL_STAND=$PORTAL_STAND
CMD ["node", "src/server.js"]

# Stufe 3: dasselbe Image mit restic, für den Backup-Dienst
FROM restic/restic:0.20.0 AS restic

FROM portal AS backup
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
ENTRYPOINT ["node", "src/backup.js"]
CMD []
