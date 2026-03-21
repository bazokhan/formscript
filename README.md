# FormScript

Design **versioned form JSON**, preview with **Vanilla**, **Formik**, or **React Hook Form**, and embed the same renderers in your app. FormScript is a React + Vite app: a visual editor for structure, conditions, and props, with a stable export contract.

**JSON contract:** Exported forms include `schemaVersion: 1` and validate against `public/schemas/form-configuration-v1.schema.json` (mirrored under `src/schemas/`). Definitions are persisted in **localStorage** in the browser; use **Export / Import** for files and portability.

## Features

- Create and manage form fields with various types and configurations
- Organize fields into sections
- Conditional visibility, validation, and behavior
- Async options loading in preview (CORS may require same-origin or a proxy)
- Live preview: Vanilla, Formik, React Hook Form
- Export / import JSON (optional manifest for governance)
- Tags, owner, domain, and per-field PII / sensitivity metadata

## Stack

- React, TypeScript, Vite
- Tailwind CSS, shadcn/ui
- React Router
- Formik, React Hook Form
- Axios

## Getting started

**Prerequisites:** Node.js 18+ (recommended), npm or yarn.

```bash
git clone https://github.com/yourusername/formscript.git
cd formscript
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Documentation site (Docusaurus)

The long-form docs live in `docs/` as a separate package.

```bash
cd docs
npm install
npm run start
```

By default Docusaurus serves at **[http://localhost:3000](http://localhost:3000)** (not the Vite port). Production build: `npm run build` then `npm run serve` inside `docs/`.

Canonical URLs for the doc site and “Open app” links are centralized in **`docs/src/siteConstants.ts`**—edit that when you deploy or change ports.

## Usage (quick)

1. **Forms** — create a form, add sections and fields, configure validation and conditions.
2. **Preview** — paste or load JSON, switch renderer tabs, try props and async behavior.
3. **Embed** — download the renderer bundle ZIP from the app; see in-app embed notes for integration.

## Project layout (high level)

- `src/components/form-builder` — editor UI
- `src/runtime` — Vanilla / Formik / RHF renderers
- `src/context`, `src/hooks` — app state
- `src/pages`, `src/layouts` — routes and shell
- `src/schemas` — JSON Schema for v1 export
- `docs/` — Docusaurus documentation site (`cd docs && npm install && npm run start`)

## License

MIT — see `LICENSE` if present in the repository.

## Credits

- [shadcn/ui](https://ui.shadcn.com/)
- [Formik](https://formik.org/), [React Hook Form](https://react-hook-form.com/)
- [Tailwind CSS](https://tailwindcss.com/)
