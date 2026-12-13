# `@formscript/render-print`

A paginated PDF for a form, from the same render intents the HTML binding uses.

```ts
import { renderPrintPdf } from '@formscript/render-print';

const pdf = renderPrintPdf({ document, engine });   // Uint8Array
```

## What it does, and what it refuses to do

The print path is a renderer like any other. It asks `@formscript/render` for the
tree of §15.2 intents, reads the values the engine already holds, and writes them
down. Three consequences, each of them a test:

- **It never evaluates.** No transaction runs while printing, so a printed form
  cannot show a different answer from the screen it was printed from.
- **The text of a value is the HTML binding's text.** `displayText` is the same
  function, so the two bindings cannot disagree about how a value is written.
- **The same document and the same values produce the same bytes.** The PDF writer
  reads no clock and writes no identifier it did not derive from the content, so a
  change in a printed form is a change in the document rather than a change in a
  library's idea of a timestamp. A test pins the digest.

## What it is not

- **Not a layout engine.** One column, Helvetica, A4, a fixed margin. A form that
  needs two columns or a house font needs a different renderer, and this one will
  not pretend to be it.
- **Not a font-embedding path.** Text outside ASCII is written as `?`: the
  standard fourteen fonts are encoded in PDFDocEncoding, and a character outside
  it would print as nothing on one reader and as something else on another. A
  print path that promised more would have to embed a font, which is its own
  piece of work.
- **Not a signature or image path.** A `RenderSignature` or `RenderFile` intent
  prints as a value, not as an image, because the intent carries no bytes.

## The limits, stated

Pagination breaks a line onto the next page and drops nothing; a line taller than
a page is still written. A repeat prints one block per element, read from the
snapshot, because the render tree holds one node per declared field rather than
one per instance.
