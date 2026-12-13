#!/usr/bin/env python3
"""The SMT obligations, each of which has to come back unsat.

A proof obligation here is a file that asserts the negation of a lemma. Z3
answering `unsat` means the negation has no model, which is the lemma. Anything
else — `sat`, `unknown`, or a failure to run — is a proof that did not happen, and
this script fails on it rather than reporting a pass.

Z3 is not vendored: the CI job installs `z3-solver`, and this script drives the
library it ships. A checkout without it fails here rather than skipping the
obligations, because a proof nobody ran is not evidence.

    python3 scripts/check-smt.py
"""

from __future__ import annotations

import pathlib
import sys

try:
    import z3
except ImportError:  # pragma: no cover - the failure path is the point
    print("check-smt: z3 is not installed; the obligations cannot be checked", file=sys.stderr)
    sys.exit(1)


def main() -> int:
    root = pathlib.Path(__file__).resolve().parent.parent
    files = sorted((root / "specs" / "smt").glob("*.smt2"))
    if not files:
        print("check-smt: no obligations in specs/smt", file=sys.stderr)
        return 1

    status = 0
    for path in files:
        solver = z3.Solver()
        solver.add(z3.parse_smt2_file(str(path)))
        result = solver.check()
        if result == z3.unsat:
            print(f"check-smt: {path.relative_to(root)}: unsat")
            continue
        print(f"check-smt: {path.relative_to(root)}: {result} (expected unsat)", file=sys.stderr)
        if result == z3.sat:
            print(f"  a model of the negation: {solver.model()}", file=sys.stderr)
        status = 1
    return status


if __name__ == "__main__":
    sys.exit(main())
