# Bauanleitung für das App-Image (wird von docker-compose.yml benutzt).

FROM node:22-alpine

WORKDIR /app

# Erst nur die Paketlisten kopieren und installieren. Docker merkt sich diesen
# Schritt, solange sich package.json nicht ändert: spätere Builds gehen schneller.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Danach den eigentlichen Code
COPY migrations ./migrations
COPY public ./public
COPY src ./src

ENV NODE_ENV=production
EXPOSE 3000

# Startet den Server; Migrationen laufen beim Start automatisch
CMD ["npx", "tsx", "src/server.ts"]
