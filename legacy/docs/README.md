# FormScript documentation (Docusaurus)

## Commands

```bash
npm install
npm run start    # dev server
npm run build
npm run serve
```

## Favicon

Browsers request **`/favicon.ico`** at the site root. This repo keeps:

- **`static/favicon.ico`** — generated from `favicon.svg` (after `pip install -r scripts/requirements-favicon.txt`, run `python scripts/generate-favicon.py` from `docs/`).
- **`static/favicon.svg`** — same mark as the app; linked from `docusaurus.config.ts` `headTags` for SVG-capable clients.

## URLs

Edit **`src/siteConstants.ts`**:

- **`DOCS_SITE_URL`** — must match how you open this site (default `http://localhost:3000` for `npm run start`). Used as Docusaurus `url` (SEO / canonical).  
- **`FORMSCRIPT_APP_ORIGIN`** — Vite app for “Open app” links (default `http://localhost:5173`).

## Content

- Pages: `docs/docs/`  
- Sidebar: `sidebars.ts`  
- Theme: `src/css/custom.css`  
- Landing: `src/pages/index.tsx`  

Blog is disabled (`blog: false`).
