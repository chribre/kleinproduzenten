# App image (used by docker-compose.yml).

FROM node:22-alpine

WORKDIR /app

# Install dependencies first. Docker caches this step as long as
# package.json does not change, so later builds are faster.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Then the code
COPY migrations ./migrations
COPY public ./public
COPY src ./src
COPY texte ./texte

ENV NODE_ENV=production
EXPOSE 3000

# Start the server; migrations run automatically on start
CMD ["npx", "tsx", "src/server.ts"]
