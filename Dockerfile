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
# The pin the site publishes is read out of the manifest, and the §18.7 rows
# name directories of documents that live beside it. Both have to be in the
# image: without the directories the suite cannot read the documents it names,
# and the build fails.
COPY fixtures/manifest.json ./fixtures/manifest.json
COPY fixtures/includes/ ./fixtures/includes/
COPY conformance.json ./
COPY FormScript-Language-Specification.md ./

# The packages resolve each other through their built entry points, so the
# workspace has to be compiled before the site tooling imports it.
RUN npm run build
RUN npm run build:site

FROM nginx:1.27-alpine AS runtime

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/site/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
