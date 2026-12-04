# The FormScript documentation website.
#
# The build compiles the reference implementation to browser JavaScript and
# renders the site from the Markdown in site/content, the package READMEs and
# the specification itself. The result is a static site, served by nginx.

FROM node:22-alpine AS build

WORKDIR /app

# The workspace packages are copied before the install so that npm links them
# into node_modules; the site tooling imports them by package name.
COPY package.json package-lock.json ./
COPY packages/ ./packages/
RUN npm ci --no-audit --no-fund

COPY tsconfig.json tsconfig.base.json tsconfig.site.json tsconfig.scripts.json vitest.config.ts ./
COPY scripts/ ./scripts/
COPY site/ ./site/
COPY corpus/ ./corpus/
# The site build reads the fixtures: the manifest carries the pin it publishes,
# the oracle fixture carries the composition it publishes, and the §18.7 rows
# name directories of documents that live beside them. The whole directory is
# copied, because a fixture the build reads and the image does not carry is a
# build that fails — or, worse, one that publishes zeroes.
COPY fixtures/ ./fixtures/
COPY conformance.json ./
COPY FormScript-Language-Specification.md ./

# The packages resolve each other through their built entry points, so the
# workspace has to be compiled before the site tooling imports it.
RUN npm run build
# Optional: set both to include an analytics script in the built site (off by default).
ARG FORMSCRIPT_ANALYTICS_SCRIPT_URL
ARG FORMSCRIPT_ANALYTICS_WEBSITE_ID
ENV FORMSCRIPT_ANALYTICS_SCRIPT_URL=$FORMSCRIPT_ANALYTICS_SCRIPT_URL FORMSCRIPT_ANALYTICS_WEBSITE_ID=$FORMSCRIPT_ANALYTICS_WEBSITE_ID
RUN npm run build:site

FROM nginx:1.27-alpine AS runtime

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/site/dist /usr/share/nginx/html
# The deployed commit, written at container start from the deployment's own environment.
COPY docker-entrypoint.sh /docker-entrypoint.d/40-commit-stamp.sh
RUN chmod +x /docker-entrypoint.d/40-commit-stamp.sh

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
