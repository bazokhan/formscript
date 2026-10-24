/**
 * A property of the language.
 *
 * A property is a statement that must hold for every input the generator can
 * produce — not for the handful of cases a hand-written test happens to
 * think of. Each one names the specification statement it checks, so a
 * failure says which rule was broken and not only that something differs.
 */
export interface Property {
  /** A stable identifier, used in the report and in the site. */
  readonly id: string;
  /** The statement of the specification the property checks. */
  readonly spec: string;
  /** The property in one line. */
  readonly title: string;
  /** The property in plain English. */
  readonly what: string;
  /** Runs the property; a counterexample is shrunk and printed. */
  readonly run: (options: { readonly numRuns: number; readonly seed?: number }) => void;
}

/** How the property suite is run. */
export interface RunOptions {
  /** How many generated cases each property gets. */
  readonly numRuns: number;
  /** The seed, so a failure can be reproduced exactly. */
  readonly seed?: number;
}
