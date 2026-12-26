# syntax=docker/dockerfile:1

# The image of wsctl, with everything that it needs on its machine: Node, the fonts of documents, the programs with which
# PostgreSQL is backed up, and pnpm for plugins. compose.yaml starts it together with a database and a web server.

# Nothing of wsctl depends on the processor, so this is done once for all of them.
FROM --platform=$BUILDPLATFORM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS source
WORKDIR /wsctl
COPY package.json ./
RUN npm install --global "$(node --print 'JSON.parse(fs.readFileSync("package.json")).packageManager')"
COPY . .

FROM source AS built
RUN pnpm install --frozen-lockfile --ignore-scripts && pnpm build

# The client of the API, as `npm install` takes it.
FROM built AS packed
RUN pnpm --dir packages/client pack --pack-destination /packed
FROM scratch AS client
COPY --from=packed /packed /

# What runs is the source, with the pages as they were built and without what only developers need.
FROM source AS complete
# Each plugin imports wsctl as its peer. pnpm links it for developers only, and Node.js finds it here for all of them.
RUN pnpm install --frozen-lockfile --ignore-scripts --prod && ln --symbolic ../.. node_modules/@nmnmcc/wsctl
COPY --from=built /wsctl/dist/client dist/client

# The same for machines without containers, which bring the rest themselves.
FROM scratch AS files
COPY --from=complete /wsctl /

FROM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
LABEL org.opencontainers.image.source="https://github.com/nmnmcc/wsctl"
LABEL org.opencontainers.image.licenses="AGPL-3.0-only"
# Debian has the programs of an older PostgreSQL, which cannot back up a newer one.
ADD --chmod=644 --checksum=sha256:0144068502a1eddd2a0280ede10ef607d1ec592ce819940991203941564e8e76 \
  https://www.postgresql.org/media/keys/ACCC4CF8.asc /usr/share/keyrings/postgresql.asc
RUN echo "deb [signed-by=/usr/share/keyrings/postgresql.asc] http://apt.postgresql.org/pub/repos/apt trixie-pgdg main" \
    > /etc/apt/sources.list.d/postgresql.list \
  && apt-get update \
  && apt-get install --yes --no-install-recommends fonts-noto-cjk fonts-noto-core postgresql-client-18 \
  && rm -r /var/lib/apt/lists/*
# Without a key in the environment, an installation makes one for itself, once, and keeps it with its data.
COPY --chmod=755 <<'SCRIPT' /usr/local/bin/wsctl
#!/bin/sh
set -eu
key=$WSCTL_DATA_DIR/secret-key
if [ -z "${WSCTL_SECRET_KEY:-}" ]; then
  if [ ! -e "$key" ]; then
    (umask 077 && node /opt/wsctl/src/main.ts keygen > "$key.new")
    mv "$key.new" "$key"
  fi
  WSCTL_SECRET_KEY=$(cat "$key")
  export WSCTL_SECRET_KEY
fi
exec node /opt/wsctl/src/main.ts "$@"
SCRIPT
COPY --from=complete /wsctl /opt/wsctl
# `wsctl plugins install` has pnpm install what the operator wants besides the plugins that are in there already.
RUN npm install --global "$(node --print 'JSON.parse(fs.readFileSync("/opt/wsctl/package.json")).packageManager')" \
  && npm cache clean --force
RUN install --directory --owner=node --group=node --mode=700 /var/lib/wsctl /var/cache/wsctl
ENV NODE_ENV=production \
  NODE_COMPILE_CACHE=/var/cache/wsctl \
  PATH=/usr/lib/postgresql/18/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  WSCTL_DATA_DIR=/var/lib/wsctl \
  WSCTL_HOST=0.0.0.0
USER node
# Node.js keeps what it has compiled, apart for each user. The one who runs wsctl makes it here, for every start to come.
RUN node /opt/wsctl/src/main.ts --help > /dev/null
WORKDIR /var/lib/wsctl
EXPOSE 8080
HEALTHCHECK --start-period=2m --start-interval=2s CMD node --eval ' \
  const { WSCTL_PORT = "8080", WSCTL_URL } = process.env; \
  const path = new URL(WSCTL_URL).pathname.replace(/\/$/, ""); \
  const { ok } = await fetch(`http://127.0.0.1:${WSCTL_PORT}${path}/healthz`); \
  process.exit(ok ? 0 : 1);'
ENTRYPOINT ["wsctl"]
CMD ["serve"]
