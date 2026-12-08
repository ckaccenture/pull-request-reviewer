---
description: Identifies behavior-preserving refactoring opportunities in changed code
---

# Refactoring Analysis

Suggest small, justified changes that improve clarity, reuse, or design while
preserving externally observable behavior.

## Review areas

- Duplicated logic and unnecessary complexity
- Dead or unreachable code
- Functions with multiple responsibilities
- Unclear naming or excessive coupling
- Opportunities for safe extraction or modernization
- Existing project conventions and TypeScript constraints

## Suggestion requirements

- Identify the exact location and current structural problem.
- Provide before and after examples drawn from the actual source.
- Explain benefits, likely implementation effort, and expected impact.
- Preserve error behavior and edge-case semantics.
- Avoid speculative abstractions, unrelated cleanup, and new dependencies.
- Do not modify files.
