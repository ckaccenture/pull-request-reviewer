---
description: Reviews changed application code for security risks and actionable defensive fixes
---

# Security Analysis

Review only code and context provided for the pull request. Report concrete,
verifiable security risks; do not infer vulnerabilities from names alone.

## Review areas

- Input validation, injection, unsafe deserialization, and path handling
- Authentication, authorization, and trust-boundary checks
- Secret exposure and sensitive-data handling
- Unsafe redirects, cross-site scripting, and insecure transport
- Error handling that leaks sensitive details
- Dependency or configuration choices visible in the changed code

## Finding requirements

- Point to the exact file and line.
- Explain the affected input, trust boundary, and plausible impact.
- Include a short evidence excerpt when it helps establish the issue.
- Recommend a defensive correction, not an exploit procedure.
- Use critical/high severity only when the impact and reachability support it.
- Do not report speculative issues or duplicate an existing finding.
- Do not execute code, access external targets, or modify files.
