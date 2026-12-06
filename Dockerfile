# ---------- Build stage ----------
FROM node:24.22.2-bookworm-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npx prisma generate --config=prisma7.config.ts
RUN npm run build

# ---------- Production stage ----------
FROM node:24.22.2-bookworm-slim AS production

ENV NODE_ENV=production

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev --omit=optional && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma7.config.ts ./prisma7.config.ts

USER node
EXPOSE 3000

CMD ["node", "dist/main.js"]
