# The FormScript documentation website.
#
# The build compiles the reference implementation to browser JavaScript and
# renders the site from the Markdown in site/content, the package READMEs and
# the specification itself. The result is a static site, served by nginx.

FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.base.json tsconfig.site.json tsconfig.scripts.json ./
COPY scripts/ ./scripts/
COPY packages/ ./packages/
COPY site/ ./site/
COPY FormScript-Language-Specification-v2_0_0-r7.md ./

RUN npm run build:site

FROM nginx:1.27-alpine AS runtime

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/site/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
