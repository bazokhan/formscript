---
title: Drafts that survive a device change — FormScript snapshots
description: Snapshots carry content, touched, applicability, overrides, page, version and profile. Restore recomputes validity and refuses a version it cannot implement.
---

# Drafts that survive a device change

They start on the phone and finish on a laptop, and the in-progress answers have changed meaning.

**Promise.** A snapshot is specified JSON: content, touched, applicability, overrides, page, document version, and profile. Restoring recomputes validity. A snapshot whose version or profile is unimplemented is rejected — not partially restored. An overridable suggested value keeps the person’s edit. Save and resume across devices can share that shape.

<div class="mk-points">
  <div class="mk-point">
    <h2>Specified JSON</h2>
    <p>Content, touched, applicability, overrides, page, document version and profile — a shape, not a blob.</p>
  </div>
  <div class="mk-point">
    <h2>Restore recomputes validity</h2>
    <p>Resuming a draft re-evaluates the rules against the restored answers instead of trusting stored state.</p>
  </div>
  <div class="mk-point">
    <h2>Your edit survives</h2>
    <p>An overridable suggested value keeps the person’s edit rather than overwriting it with the default.</p>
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
}
```

A phone that saved with income `8000` and a laptop that resumes it must agree the guarantor was never asked — and must not invent a blank `guarantor_name`.

<div class="boundary">
<strong>Boundary.</strong> Byte-stable restore across *two* runtimes is level 4, and it is claimed — a second implementation agrees on every value, validity, error code and output. There is no automatic migration between form revisions; the application binds a session to a file.
</div>

<div class="cta">
  <a class="button" href="/playground/#loan-application">Open the playground</a>
  <a class="button ghost" href="/docs/">Docs</a>
</div>
