# syntax=docker/dockerfile:1
# Node 22.12+ is required. The mutable 22 tag receives security fixes on --pull.
FROM node:26-bookworm-slim AS build
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY client ./client
COPY config ./config
COPY server ./server
COPY shared ./shared
COPY assets ./assets
COPY tests ./tests
RUN npm test

FROM node:26-bookworm-slim
ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    FROSTVALE_DEV=0 \
    FROSTVALE_PRODUCTION=1 \
    FROSTVALE_SAVE_DIR=/app/save \
    HOME=/tmp \
    TMPDIR=/tmp
WORKDIR /app
COPY --from=build /src/package.json /src/package-lock.json ./
COPY --from=build /src/node_modules ./node_modules
COPY --from=build /src/client ./client
COPY --from=build /src/config ./config
COPY --from=build /src/server ./server
COPY --from=build /src/shared ./shared
COPY --from=build /src/assets ./assets
COPY save/.gitkeep ./save/.gitkeep
RUN chown -R 10001:10001 /app/save \
 && chmod -R a-w /app/node_modules /app/client /app/config /app/server /app/shared /app/assets /app/package.json /app/package-lock.json
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:8080/healthz').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
STOPSIGNAL SIGTERM
CMD ["node", "server/index.js"]
