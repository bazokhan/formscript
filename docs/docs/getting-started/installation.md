---
sidebar_position: 1
---

# Installation

Run the FormScript **app** from the repository root (not from `docs/`).

## Prerequisites

- **Node.js** 18+ recommended  
- **npm**, **pnpm**, or **yarn**

## Steps

### 1. Get the code

Clone or copy the repository, then open the project root (where the root `package.json` lives):

```bash
cd formscript   # or your checkout folder name
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the dev server

```bash
npm run dev
```

The Vite dev server defaults to **http://localhost:5173** (see `vite.config` if you changed the port).

### 4. Documentation site (optional)

From the **`docs/`** directory:

```bash
cd docs
npm install
npm run start
```

That serves the Docusaurus site (typically **http://localhost:3000**). Set both origins in **`docs/src/siteConstants.ts`** if you use different ports or deploy either site.

## Layout (high level)

```
formscript/
├── docs/                 # This documentation (Docusaurus)
├── public/               # Static assets, JSON Schema
├── src/
│   ├── components/       # UI + form builder
│   ├── context/          # App state
│   ├── layouts/          # Shell
│   ├── pages/            # Routes
│   ├── runtime/          # Preview renderers
│   └── types/            # TypeScript contracts
├── package.json
└── README.md
```

## Next steps

- [Quick start](quick-start.md) — first form in the UI  
- [Configuration](configuration.md) — persistence and JSON contract  
- [Introduction](../intro.md) — product overview  
