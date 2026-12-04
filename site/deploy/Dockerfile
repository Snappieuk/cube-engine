# Builds the site from the repo and serves it with nginx on port 8080, as a non-root user.
# Build from the repo root: docker build -f site/deploy/Dockerfile -t engine3-site .
FROM node:22-alpine AS build
WORKDIR /repo
COPY latest.json ./
COPY source/engine/src/help.js source/engine/src/help.js
COPY samples/visuals samples/visuals
COPY site/package.json site/package-lock.json site/build.mjs site/
RUN cd site && npm ci --omit=optional --ignore-scripts=false
COPY site/src site/src
RUN node site/build.mjs

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY site/deploy/nginx/security.conf /etc/nginx/snippets/security.conf
COPY site/deploy/nginx/site.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/site/dist /usr/share/nginx/html
EXPOSE 8080
