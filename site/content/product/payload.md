---
title: The payload is the contract — FormScript
description: The output block is the allowlist. Omitted means not asked; null means asked and left blank.
---

# The payload is the contract

The PDF or the email omits a field the API requires — or includes one the person was never asked.

**Promise.** The `output` block is the allowlist. An inapplicable field is **omitted**. An applicable empty field is JSON `null`. Pages and sections add no data level, so moving a field between steps does not change the JSON.

```forms
form intake version = "1.0" {
  field postcode {
    type = string
    when = country == "GB"
  }
  output {
    postcode: string
  }
}
```

A confirmation, a PDF, or an email should be a projection of `$form.output`. FormScript does not generate the PDF; it makes the payload trustworthy enough to project.

<div class="boundary">
<strong>Boundary.</strong> Over-posting of fields outside the form is stopped. Authorization is still the server’s job.
</div>

<div class="cta">
  <a class="button" href="/playground/">Open the playground</a>
  <a class="button ghost" href="/docs/">Docs</a>
</div>
