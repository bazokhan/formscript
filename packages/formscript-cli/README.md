# @formscript/cli

The command-line interface to the **FormScript Language Specification 1.0.0
** reference implementation.

Every command is a thin shell over a package: the CLI formats, the packages
decide. Nothing here re-implements a rule of the specification.

## Commands

```bash
npm run formscript -- <command> [options]
```

| Command | What it does |
|---|---|
| `lint <file...>` | Lex, parse and analyse a document; print every diagnostic with its location |
| `ast <file>` | Print the parsed document as JSON |
| `run <file> [p=v ...]` | Evaluate a form and print its output document |
| `impact <tree>` | List the modules of a tree and the documents that depend on them |
| `impact <before> <after>` | Report what a change to a tree breaks in the documents that use it |
| `conformance [spec.md]` | Run the conformance suite of §18 against the specification |
| `spec-lint [spec.md]` | Lint the specification document itself |
| `errors` | List the error catalogue of §14, by category |
| `level` | Declare the conformance level of §15.1, with its evidence |
| `help` | Print the usage |

| Option | Effect |
|---|---|
| `--all` | Report every diagnostic, not only the earliest stage's errors (Spec-2.5) |
| `--state` | Print the state of every field as well as the output |
| `--json` | Print the output document as indented JSON; for `impact`, print the report |

| Exit code | Meaning |
|---|---|
| `0` | Success |
| `1` | The document has errors, the transaction did not commit, or the change broke a consumer |
| `2` | The command line or the input file could not be used |

## Examples

```bash
# A clean document, and one with an undefined reference.
npm run formscript -- lint examples/demo.forms
npm run formscript -- lint examples/demo.forms --all

# Evaluate a form. The values are raw text, so the engine applies the
# coercions of Spec-5.16 to them rather than to a JavaScript value.
npm run formscript -- run examples/demo.forms name=Ada age=36

# The conformance suite and the specification lint.
npm run formscript -- conformance
npm run formscript -- spec-lint

# The declared conformance level of §15.1, with its evidence.
npm run formscript -- level
```

## The impact report

`impact` reads a **tree** of documents: every `.forms` file under a path, and
the includes between them.

```bash
# Which modules are there, and who depends on them?
npm run formscript -- impact forms/

# What does a change break? The exit code is 1 when it breaks something.
npm run formscript -- impact main/ feature/
```

The listing tells a document that **includes** a module from one that **reaches**
it through another module. A change to the module reaches both, and the two are
not the same relation:

```text
formscript impact — 3 documents, 2 modules
  modules/address.forms  2 declarations, 2 dependents
    includes  modules/person.forms
    reaches   loan.forms
  modules/person.forms  0 declarations, 1 dependents
    includes  loan.forms
```

A change breaks a consumer when the consumer reads a declaration the change
removed, or one whose type changed. The report names the consumer and the
path it reads the declaration by, so the failure is a sentence rather than a
diff to read:

```text
formscript impact — 3 documents, 1 modules, 1 changes
  changed modules/address.forms  city  string → number
            application.forms reads city
            loan.forms reads addr.city

1 breaking change
```

The two trees are matched by the path of each document relative to its own
root, so the same tree in two checkouts compares cleanly.

A **parameter** of a module is part of that module's contract, and the report
follows it. A document that supplies a value for a parameter depends on the
module declaring it; a document that supplies none takes the value the module
declares. So a change to a declared value reaches the documents that take it
and not the ones that supply their own, and a parameter that is removed or
renamed breaks the documents that supply it:

```text
formscript impact — 3 documents, 1 modules, 1 changes
  changed modules/address.forms  street_default  "Main Street" → "Broadway"
            application.forms takes the declared value of street_default

1 breaking change
```

A declaration that reads a parameter is not reported when the parameter is
renamed: the rename is a change of the parameter, and the declaration still
reads a parameter.

## The conformance level

`level` prints the implementation's declared level and checks it. The
declaration is read from `conformance.json` at the repository root, and the
check re-reads §6.4 from the specification and compares its builtin list with
the evaluator's — so a builtin added to the specification without an
implementation turns the command red.

The exit code is `1` when the declared level is not supported by the evidence.

## The output document

A `run` prints the output document as one JSON object. Numbers appear as
**strings** holding their canonical decimal text, because the engine returns a
JavaScript value tree rather than JSON text and a JSON number cannot carry a
canonical decimal (Spec-4.36). A `number` or `integer` is therefore emitted as
its canonical form — `"36"`, `"1.5"`, `"1E+21"`.

## Public API

The CLI is also a library, so the commands can be embedded or tested:

```ts
import { runCli, BufferedIo } from '@formscript/cli';

const io = new BufferedIo();
const code = runCli(['lint', 'form.forms'], io);
console.log(code, io.outText);
```

`runCli(argv, io)` returns the exit code and never touches `process` itself, so
it is safe to call from a test.

## Not implemented

* `conformance` and `spec-lint` default to the specification file in the
  repository root; they do not search for it.
* The `run` command applies input assignments only. It does not mutate a
  repeat, drive an `action`, or fetch a `source` — those belong to §11 and to
  the runtime, not to the engine's input transaction.
