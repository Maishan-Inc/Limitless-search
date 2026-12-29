FROM node:24-alpine AS web-deps
WORKDIR /web
COPY web/limitless_search_web/package.json web/limitless_search_web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --fetch-retries=4 --maxsockets=8

FROM web-deps AS web-builder
COPY web/limitless_search_web/ ./

ARG NEXT_PUBLIC_API_BASE=http://127.0.0.1:8888

ARG NEXT_PUBLIC_SOLANA_RPC_URL
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE
ENV NEXT_TELEMETRY_DISABLED=1

RUN ./node_modules/.bin/esbuild src/lib/manga/node-entry.ts --bundle --platform=node --format=cjs --target=node20 --outfile=/manga-node.cjs \
    && npm run build

FROM --platform=$BUILDPLATFORM golang:1.26.12-alpine AS backend-builder
RUN apk add --no-cache git ca-certificates tzdata
WORKDIR /backend
COPY backend/limitless_search/go.mod backend/limitless_search/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download && go mod verify
COPY backend/limitless_search/ ./

ARG VERSION=dev
ARG BUILD_DATE=unknown
ARG VCS_REF=unknown
ARG TARGETARCH

RUN --mount=type=cache,target=/go/pkg/mod CGO_ENABLED=0 GOOS=linux GOARCH=${TARGETARCH} go build -ldflags="-s -w -extldflags '-static'" -o /out/pansou .

FROM node:24-alpine AS runner
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app

RUN mkdir -p /app/cache /app/data/rankings /app/data/admin /app/web/.next

COPY --from=backend-builder /out/pansou /app/pansou
COPY --from=web-builder /web/public /app/web/public
COPY --from=web-builder /web/.next/standalone /app/web
COPY --from=web-builder /web/.next/static /app/web/.next/static
COPY --from=web-builder /web/bootstrap.js /app/web/bootstrap.js
COPY --from=web-builder /manga-node.cjs /app/manga-node.cjs
COPY docker/start.sh /app/start.sh

RUN chmod +x /app/pansou /app/start.sh

ENV TZ=Asia/Shanghai \
    PORT=8888 \
    WEB_PORT=3200 \
    HOSTNAME=0.0.0.0 \
    NEXT_PUBLIC_API_BASE=http://127.0.0.1:8888 \
    NEXT_TELEMETRY_DISABLED=1

ARG VERSION=dev
ARG BUILD_DATE=unknown
ARG VCS_REF=unknown

LABEL org.opencontainers.image.title="Limitless Search" \
      org.opencontainers.image.description="Limitless Search full-stack image" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.url="https://github.com/Maishan-Inc/Limitless-search" \
      org.opencontainers.image.source="https://github.com/Maishan-Inc/Limitless-search" \
      maintainer="Maishan Inc."

EXPOSE 3200 8888

CMD ["/app/start.sh"]
