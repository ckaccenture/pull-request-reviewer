---
description: Assesses test quality, missing scenarios, assertions, and edge-case coverage
---

# Test Analysis

Compare changed code with the relevant tests. Estimate coverage statically;
do not claim tests were run or measured coverage was collected.

## Review areas

- Changed behavior without a corresponding test
- Boundary, invalid-input, and error-handling cases
- Asynchronous rejection, timeout, and cleanup paths
- Branches and state transitions
- Weak, vacuous, or overly broad assertions
- Tests coupled to implementation details rather than observable behavior

## Recommendation requirements

- Identify the source symbol or branch and the relevant test file, if any.
- State a concrete scenario, input, and expected behavior.
- Give one or more assertions that would prove the behavior.
- Distinguish missing tests from tests that exist but do not verify behavior.
- Do not invent expected behavior absent from the source or specification.
- Do not execute tests or modify files.
