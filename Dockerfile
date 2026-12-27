# syntax=docker/dockerfile:1
# Built on the native platform; only the runtime stage is per-architecture.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/next/package.json packages/next/
COPY apps/server/package.json apps/server/
COPY examples/next-site/package.json examples/next-site/
RUN npm ci
COPY tsconfig.base.json ./
COPY packages/core packages/core
COPY apps/server apps/server
RUN npm run build -w @longroad/core && npm run build -w @longroad/server

FROM node:24-alpine
ENV NODE_ENV=production PORT=4400 HOSTNAME=0.0.0.0 LONGROAD_DATA_DIR=/data NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /repo/apps/server/.next/standalone ./
COPY --from=build /repo/apps/server/.next/static ./apps/server/.next/static
COPY apps/server/scripts ./scripts
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 4400
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:4400/api/health || exit 1
CMD ["node", "apps/server/server.js"]
