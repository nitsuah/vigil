# Visual docs: finishing the adoption

The shared workflow runs Playwright/diagram generation in a read-only job, uploads the patch, then applies it in a separate trusted job. The trusted job does not execute repository code. See [the visual-diff policy](../../docs/VISUAL_DIFF_POLICY.md).

## Visual evidence
The next stage adds a gallery containing before/after, heatmap and annotated images, with connected changed-region boxes and per-image measurements. Link both the HTML gallery and JSON report in every generated PR. Never treat pixel counts as proof of semantic correctness.

## Acceptance
Default GREEN means byte-identical output. A repo may configure a tightly measured noise budget only after three or more identical Docker captures. Any meaningful pixel, text, number, control, component, DOM-geometry, or layout change remains AMBER for a human. Missing or deleted required shots, failed journeys, invalid files, or unexpected patch paths are RED.

## Provenance
Record the exact source SHA/base SHA, workflow revision, browser and viewport, baseline and output hashes, and generated-file paths. Commit ancestry alone does not prove a screenshot change is valid.

## Security
The capture job must have contents:read only and checkout persist-credentials:false. Only the trusted patch-validation job gets write permissions. It must validate paths and file modes and must not check out or execute code from the generated branch. Enable auto-merge only after a future trusted classifier reports GREEN and all required CI/risk/security checks pass.

## Repo-specific
Keep APIs mocked, time frozen, viewport/browser/container pinned, and fonts/network settled. Reuse journey suites instead of creating duplicate screenshot specs. See the central policy before configuring any auto-merge behavior.
