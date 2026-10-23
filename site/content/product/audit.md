---
title: Legal can read the rule — auditable FormScript documents
description: The form document is the rule, so it diffs in review. Diagnostics carry stable, translated codes, and a snapshot from a version you cannot implement is refused.
---

# Legal can read the rule

The eligibility rule is buried in three codebases. Support cannot tell which rule was live when an application was decided.

**Promise.** The document is the rule — it diffs in review. Diagnostics carry stable codes (`E-VAL-…`, `E-TYPE-…`); messages can be translated. A snapshot records the document version and the profile; a runtime must reject a snapshot it cannot implement rather than restore it halfway.

<div class="mk-points">
  <div class="mk-point">
    <h3>The file is the evidence</h3>
    <p>Reviewers read the same document the engine runs. The rule is visible in the diff, not buried in three codebases.</p>
  </div>
  <div class="mk-point">
    <h3>Stable codes</h3>
    <p>Diagnostics carry codes like <code>E-VAL-01</code>. Messages can be translated; the code never moves.</p>
  </div>
  <div class="mk-point">
    <h3>Refuse, do not guess</h3>
    <p>A snapshot from an unimplemented version is rejected outright rather than restored halfway.</p>
  </div>
</div>

```forms
form loan version = "1.0" {
  field annual_income {
    type = number
    validate { min = 0 }
  }
  group guarantor {
    field guarantor_name {
      type = string
      when = annual_income > 10000
      required = true
    }
  }
  output {
    annual_income: number
    guarantor.guarantor_name: string
  }
}
```

Reviewers read the same file the engine runs. A rejected snapshot names the version it refused.

<div class="boundary">
<strong>Boundary.</strong> Reading a rule is not the same as unsupervised authoring. Language version and form revision are different concepts — git versions the file; `version = "1.0"` pins the language.
</div>

<div class="cta">
  <a class="button" href="/playground/#loan-application">Open the playground</a>
  <a class="button ghost" href="/docs/">Docs</a>
</div>
