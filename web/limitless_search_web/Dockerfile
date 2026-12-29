FROM node:24-alpine AS deps
WORKDIR /app

# Install dependencies
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --fetch-retries=4 --maxsockets=8

# Build application
FROM deps AS builder
COPY . .

ARG NEXT_PUBLIC_API_BASE

ARG NEXT_PUBLIC_SOLANA_RPC_URL
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3200
ENV HOSTNAME=0.0.0.0

# Copy standalone build output
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/bootstrap.js ./bootstrap.js

EXPOSE 3200

CMD ["node", "bootstrap.js"]
