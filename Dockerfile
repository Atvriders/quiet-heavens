# syntax=docker/dockerfile:1.7
ARG NODE_IMAGE=node:24-bookworm-slim
ARG BUILDPLATFORM

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/sim/package.json packages/sim/
COPY packages/mind/package.json packages/mind/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages ./packages
# @qh/mind's build runs scripts/copy-corpus.mjs, so the scripts must be present.
COPY scripts ./scripts
ARG GIT_SHA=unknown
RUN QH_GIT_SHA="$GIT_SHA" npm run build
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts \
 && if find node_modules -name '*.node' | grep -q .; then echo "native module in production deps" >&2; exit 1; fi

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=3060 DATA_DIR=/data
WORKDIR /app
COPY --from=build --chown=node:node /src/package.json /src/package-lock.json ./
COPY --from=build --chown=node:node /src/node_modules ./node_modules
COPY --from=build --chown=node:node /src/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build --chown=node:node /src/packages/contracts/dist ./packages/contracts/dist
COPY --from=build --chown=node:node /src/packages/sim/package.json ./packages/sim/package.json
COPY --from=build --chown=node:node /src/packages/sim/dist ./packages/sim/dist
COPY --from=build --chown=node:node /src/packages/mind/package.json ./packages/mind/package.json
COPY --from=build --chown=node:node /src/packages/mind/dist ./packages/mind/dist
COPY --from=build --chown=node:node /src/packages/server/package.json ./packages/server/package.json
COPY --from=build --chown=node:node /src/packages/server/dist ./packages/server/dist
COPY --from=build --chown=node:node /src/packages/client/dist ./packages/client/dist
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3060
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3060/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "packages/server/dist/main.js"]
