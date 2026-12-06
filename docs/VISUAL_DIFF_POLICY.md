# Visual diff and generated-asset acceptance policy

A generated image is not self-explanatory. Every screenshot refresh should include before/after images, a pixel heatmap, an annotated overlay with connected changed-region boxes, and a machine-readable report.

## Deterministic evidence
Record per file: before/after SHA-256, dimensions, changed pixel count and ratio, contiguous changed-region bounding boxes, screenshot name, source commit SHA, source base SHA, workflow revision, browser version, viewport, and capture configuration. Publish an HTML gallery plus JSON report as a workflow artifact and link it from the generated PR.

Red boxes group connected changed pixels. Green means a classifier found no differences or stayed within an explicit, empirically measured noise budget; it does not claim that pixels are semantically correct. Never label a region green based only on a heuristic or a comparison that lacks a valid baseline.

## Decisions
- GREEN: default only when screenshots are byte-identical. A repository can later define a measured and narrow rendering-noise allowance after repeated captures in the exact same pinned Docker image. Dimensions, required screenshot inventory, DOM geometry assertions, and user journey assertions must remain stable.
- AMBER: any nontrivial difference, new image, dimension change, changed text/data/control, large region, changed DOM geometry, or uncertain source correlation. Human review.
- RED: capture/journey failure, missing required image, deleted screenshot, malformed image, invalid manifest, unapproved path/file mode, or failed security/CI check. Fail closed.

## Provenance and source correlation
Use the exact triggering source SHA and checkout SHA in the manifest; restrict triggering source paths to declared UI/journey/demo/diagram inputs. Verify that the generated patch contains only the generated-output allowlist. Git ancestry is supporting information only: a source change having merged does not prove its rendered output is acceptable.

## Workflow security
The capture job runs repository code and receives contents:read only; checkout uses persist-credentials:false. It uploads the generated patch as an artifact. A separate trusted job with contents:write and pull-requests:write must not check out or execute branch/PR code. It validates all paths, file modes, patch size and manifest provenance before creating the PR.

Only GREEN PRs may enable GitHub auto-merge, after ordinary required branch-protection, risk-guard, CI, and security checks pass. Do not bypass branch protection or run untrusted code with a write token.

## Rollout
Start in report-only mode. Collect at least three identical Docker captures and verify stable output before configuring any noise budget. Keep AMBER as the default for any visual change until its false-positive rate and DOM/text assertions are understood.
