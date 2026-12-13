/**
 * GENERATED FILE — do not edit.
 *
 * Source: FormScript-Language-Specification.md, section 14.
 * Regenerate with: npm run generate:catalogue
 * Verify with:     npm test (packages/formscript-errors)
 */

export type ErrorCategory =
  | 'constraint'
  | 'lexical'
  | 'runtime'
  | 'semantic'
  | 'syntactic'
  | 'type'
  | 'warning';

export interface CatalogueEntry {
  readonly code: string;
  readonly message: string;
  readonly category: ErrorCategory;
  readonly notes: string;
}

export const ERROR_CATALOGUE = {
  'E-LEX-01': { code: 'E-LEX-01', message: "unterminated string", category: 'lexical', notes: "" },
  'E-LEX-02': { code: 'E-LEX-02', message: "invalid escape sequence", category: 'lexical', notes: "" },
  'E-LEX-03': { code: 'E-LEX-03', message: "invalid character in source", category: 'lexical', notes: "also: `&&`, `||`" },
  'E-LEX-04': { code: 'E-LEX-04', message: "unterminated block comment", category: 'lexical', notes: "" },
  'E-LEX-05': { code: 'E-LEX-05', message: "lone carriage return", category: 'lexical', notes: "" },
  'E-LEX-06': { code: 'E-LEX-06', message: "numeric literal not exactly representable in the domain of its own kind", category: 'lexical', notes: "Spec-5.30" },
  'E-SYN-01': { code: 'E-SYN-01', message: "unexpected token", category: 'syntactic', notes: "`expected: \"}\"`" },
  'E-SYN-02': { code: 'E-SYN-02', message: "unexpected end of input", category: 'syntactic', notes: "" },
  'E-SYN-03': { code: 'E-SYN-03', message: "invalid or repeated separator", category: 'syntactic', notes: "" },
  'E-SYN-04': { code: 'E-SYN-04', message: "malformed type reference", category: 'syntactic', notes: "" },
  'E-SYN-05': { code: 'E-SYN-05', message: "malformed `match` arm", category: 'syntactic', notes: "" },
  'E-SYN-06': { code: 'E-SYN-06', message: "reserved prefix `__` in identifier", category: 'syntactic', notes: "" },
  'E-SYN-07': { code: 'E-SYN-07', message: "unknown block kind", category: 'syntactic', notes: "" },
  'E-SYN-08': { code: 'E-SYN-08', message: "duplicate text key", category: 'syntactic', notes: "§4.11" },
  'E-SYN-09': { code: 'E-SYN-09', message: "parameter declaration not at the top level of the form body", category: 'syntactic', notes: "§4.16" },
  'E-SYN-10': { code: 'E-SYN-10', message: "header type on a block kind that carries no type", category: 'syntactic', notes: "Spec-4.63" },
  'E-SYN-11': { code: 'E-SYN-11', message: "more than one inline label in a block header", category: 'syntactic', notes: "Spec-4.65" },
  'E-REF-01': { code: 'E-REF-01', message: "undefined reference", category: 'semantic', notes: "includes suggestion via edit distance" },
  'E-REF-02': { code: 'E-REF-02', message: "duplicate declaration in scope", category: 'semantic', notes: "" },
  'E-REF-03': { code: 'E-REF-03', message: "include target not found", category: 'semantic', notes: "§4.15" },
  'E-REF-04': { code: 'E-REF-04', message: "include cycle", category: 'semantic', notes: "§4.15 — reports the cycle's path" },
  'E-REF-05': { code: 'E-REF-05', message: "unknown parameter", category: 'semantic', notes: "§4.16 — the included document declares no such parameter" },
  'E-REF-06': { code: 'E-REF-06', message: "parameter has no value", category: 'semantic', notes: "§4.16 — no value was supplied and none was declared" },
  'E-REF-07': { code: 'E-REF-07', message: "parameter name already used in the document", category: 'semantic', notes: "§4.16" },
  'E-REF-08': { code: 'E-REF-08', message: "parameter value is not a literal", category: 'semantic', notes: "§4.16" },
  'E-REF-09': { code: 'E-REF-09', message: "document declares parameters and has not been composed", category: 'semantic', notes: "§4.16" },
  'E-PROP-01': { code: 'E-PROP-01', message: "unknown property", category: 'semantic', notes: "includes near-miss list" },
  'E-PROP-02': { code: 'E-PROP-02', message: "property not valid for this entity", category: 'semantic', notes: "" },
  'E-PROP-07': { code: 'E-PROP-07', message: "required property missing", category: 'semantic', notes: "`type`, `version`" },
  'E-PROP-08': { code: 'E-PROP-08', message: "property value is not a boolean literal", category: 'semantic', notes: "`hidden`" },
  'E-EXT-01': { code: 'E-EXT-01', message: "unknown extension namespace", category: 'semantic', notes: "Spec-16.7, Spec-16.8" },
  'E-EXT-02': { code: 'E-EXT-02', message: "two namespaces imported under the same alias", category: 'semantic', notes: "Spec-16.8" },
  'E-EXT-03': { code: 'E-EXT-03', message: "extension version not implemented by this runtime", category: 'semantic', notes: "Spec-16.10" },
  'E-PROF-01': { code: 'E-PROF-01', message: "unknown or unsupported profile", category: 'semantic', notes: "Spec-5.26, Spec-5.44" },
  'E-CONFLICT-04': { code: 'E-CONFLICT-04', message: "`overridable` declared without `value`", category: 'semantic', notes: "Spec-8.21" },
  'E-REL-01': { code: 'E-REL-01', message: "relation has no acyclic causality assignment", category: 'semantic', notes: "Spec-8.13 — reports the member and the cycle" },
  'E-REL-02': { code: 'E-REL-02', message: "two or more members of one relation assigned in one transaction", category: 'semantic', notes: "§8.11 — the transaction does not commit" },
  'E-REL-03': { code: 'E-REL-03', message: "malformed relation", category: 'semantic', notes: "§8.10 — a member is not an input field, a field is in two relations, a member has no equation, or `hold` does not name a member" },
  'E-CONFLICT-01': { code: 'E-CONFLICT-01', message: "`value` and `default` both declared", category: 'semantic', notes: "Spec-4.41" },
  'E-CONFLICT-02': { code: 'E-CONFLICT-02', message: "duplicate `options` entry", category: 'semantic', notes: "" },
  'E-CONFLICT-03': { code: 'E-CONFLICT-03', message: "field appears twice in output path", category: 'semantic', notes: "" },
  'E-CONFLICT-05': { code: 'E-CONFLICT-05', message: "`required` declared as both a property and a constraint", category: 'semantic', notes: "Spec-8.30" },
  'E-CONFLICT-06': { code: 'E-CONFLICT-06', message: "`options` and `optionsFrom` both declared", category: 'semantic', notes: "Spec-4.27" },
  'E-CONFLICT-07': { code: 'E-CONFLICT-07', message: "header type and body `type` both declared", category: 'semantic', notes: "Spec-4.63" },
  'E-CONFLICT-08': { code: 'E-CONFLICT-08', message: "header flag or inline label duplicates a body attribute", category: 'semantic', notes: "Spec-4.64, Spec-4.65" },
  'E-OUT-01': { code: 'E-OUT-01', message: "output path does not resolve to a declared field", category: 'semantic', notes: "§4.10" },
  'E-BLOCK-01': { code: 'E-BLOCK-01', message: "block not valid at this level", category: 'semantic', notes: "e.g. `output` inside a `field`" },
  'E-VER-01': { code: 'E-VER-01', message: "document version not implemented by this runtime", category: 'semantic', notes: "§16.2, Spec-8.27" },
  'E-TYPE-01': { code: 'E-TYPE-01', message: "operator not defined for operand types", category: 'type', notes: "Spec-5.16" },
  'E-TYPE-02': { code: 'E-TYPE-02', message: "type does not match field declaration", category: 'type', notes: "" },
  'E-TYPE-03': { code: 'E-TYPE-03', message: "coercion not permitted", category: 'type', notes: "Spec-5.16" },
  'E-TYPE-04': { code: 'E-TYPE-04', message: "`enum` value not among options", category: 'type', notes: "runtime" },
  'E-TYPE-05': { code: 'E-TYPE-05', message: "argument arity mismatch", category: 'type', notes: "" },
  'E-TYPE-06': { code: 'E-TYPE-06', message: "unknown builtin function", category: 'type', notes: "" },
  'E-TYPE-07': { code: 'E-TYPE-07', message: "comparison with an absence literal by `==` or `!=`", category: 'type', notes: "Spec-5.24; suggests `is known` / `is unknown`" },
  'E-TYPE-08': { code: 'E-TYPE-08', message: "presentation-plane value used in a data position", category: 'type', notes: "Spec-12.9" },
  'E-CYCLE-01': { code: 'E-CYCLE-01', message: "computed cycle", category: 'constraint', notes: "reports full path §9.2" },
  'E-COST-01': { code: 'E-COST-01', message: "expression exceeds static cost budget", category: 'constraint', notes: "§6.6" },
  'E-COST-02': { code: 'E-COST-02', message: "evaluation exceeded runtime budget", category: 'constraint', notes: "§6.6" },
  'E-BOUND-01': { code: 'E-BOUND-01', message: "`min` exceeds `max`", category: 'constraint', notes: "statically contradictory" },
  'E-BOUND-02': { code: 'E-BOUND-02', message: "`max` exceeds type bound", category: 'constraint', notes: "Spec-10.22" },
  'E-BOUND-03': { code: 'E-BOUND-03', message: "`min` exceeds type bound", category: 'constraint', notes: "Spec-10.22" },
  'E-BOUND-04': { code: 'E-BOUND-04', message: "invalid regex in `pattern`", category: 'constraint', notes: "" },
  'E-BOUND-05': { code: 'E-BOUND-05', message: "`repeat.min` > `repeat.max`", category: 'constraint', notes: "" },
  'E-SAT-01': { code: 'E-SAT-01', message: "field provably has no satisfiable value", category: 'constraint', notes: "tier A1, §10.6" },
  'E-SAT-02': { code: 'E-SAT-02', message: "two constraints of one field provably disjoint", category: 'constraint', notes: "tier A2, §10.6" },
  'E-SAT-03': { code: 'E-SAT-03', message: "two fields' constraints provably contradictory", category: 'constraint', notes: "tier A2, §10.6" },
  'E-EVAL-01': { code: 'E-EVAL-01', message: "transaction did not stabilise", category: 'runtime', notes: "defensive; unreachable in a conforming runtime" },
  'E-EVAL-02': { code: 'E-EVAL-02', message: "null dereference", category: 'runtime', notes: "`?.` prevents" },
  'E-EVAL-03': { code: 'E-EVAL-03', message: "division by zero", category: 'runtime', notes: "yields the error value §6.3" },
  'E-EVAL-04': { code: 'E-EVAL-04', message: "index out of bounds", category: 'runtime', notes: "yields `null`" },
  'E-EVAL-06': { code: 'E-EVAL-06', message: "numeric result outside the profile's range", category: 'runtime', notes: "Spec-5.28, Spec-5.30 — the error value" },
  'E-EVAL-07': { code: 'E-EVAL-07', message: "transaction aborted: an error value reached a non-field node", category: 'runtime', notes: "§6.3 — e.g. a `when` expression" },
  'E-EVAL-05': { code: 'E-EVAL-05', message: "wrong value for field type", category: 'runtime', notes: "raw input retained as `unparsed` content (§5.6); the field is invalid by type finding, and the finding is reported against the field" },
  'E-STATE-01': { code: 'E-STATE-01', message: "write to derived field", category: 'runtime', notes: "Spec-7.4" },
  'E-STATE-02': { code: 'E-STATE-02', message: "submission refused: the form is not submittable", category: 'runtime', notes: "Spec-10.13, Spec-11.16, nothing is built, sent or queued" },
  'E-IO-01': { code: 'E-IO-01', message: "source fetch failed", category: 'runtime', notes: "Spec-11.11 — the fields that depend on the source are left without a choice set" },
  'E-IO-02': { code: 'E-IO-02', message: "action failed", category: 'runtime', notes: "includes status" },
  'E-IO-03': { code: 'E-IO-03', message: "action timed out", category: 'runtime', notes: "" },
  'E-IO-04': { code: 'E-IO-04', message: "offline queue full", category: 'runtime', notes: "" },
  'E-IO-05': { code: 'E-IO-05', message: "write refused: the record changed since it was read", category: 'runtime', notes: "Spec-11.14, reported as a conflict and never retried" },
  'E-VAL-01': { code: 'E-VAL-01', message: "required field empty", category: 'runtime', notes: "" },
  'E-VAL-02': { code: 'E-VAL-02', message: "constraint violated", category: 'runtime', notes: "" },
  'E-VAL-03': { code: 'E-VAL-03', message: "cross-field constraint violated", category: 'runtime', notes: "" },
  'E-VAL-04': { code: 'E-VAL-04', message: "`accepted` constraint not satisfied", category: 'runtime', notes: "Spec-10.9 — the field is not affirmatively `true`" },
  'E-VAL-05': { code: 'E-VAL-05', message: "constraint deferred: it could not be judged", category: 'runtime', notes: "Spec-5.12 — reported, not counted as a failure" },
  'W-TEXT-01': { code: 'W-TEXT-01', message: "user-facing text is inlined rather than externalized", category: 'warning', notes: "§12.1" },
  'W-EVAL-01': { code: 'W-EVAL-01', message: "error value absorbed by a dominant `and`/`or` operand", category: 'warning', notes: "Spec-6.18 — the value is unaffected; the failure is reported" },
  'W-VAL-01': { code: 'W-VAL-01', message: "`required` on a `boolean` field", category: 'warning', notes: "Spec-10.11 — suggests `accepted`" },
  'W-SAT-01': { code: 'W-SAT-01', message: "field is provably never applicable", category: 'warning', notes: "Spec-10.28 — a dead field" },
  'W-BUILTIN-01': { code: 'W-BUILTIN-01', message: "deprecated builtin used", category: 'warning', notes: "Spec-6.31 — `ifNull`, `iif`" },
  'W-REL-01': { code: 'W-REL-01', message: "two relation equations are not mutually consistent", category: 'warning', notes: "Spec-8.17 — tier A2, best-effort" },
  'W-REF-01': { code: 'W-REF-01', message: "a `$`-path did not resolve", category: 'warning', notes: "Spec-6.23 — the data-plane value stays absent" },
} as const satisfies Record<string, CatalogueEntry>;

export type ErrorCode = keyof typeof ERROR_CATALOGUE;

export const ERROR_CODES = Object.keys(ERROR_CATALOGUE) as ErrorCode[];
