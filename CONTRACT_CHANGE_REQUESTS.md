# Contract change requests and deviations

Rule: when a locked item is wrong or impossible, record it here, apply the smallest deviation that keeps every
other locked rule and test intact, list it under "Contract deviations" in `PROGRESS.md`, and continue.

## 1. O-CI: the "Pin the image this run built" step did not parse as YAML (2026-12-10, P0 gate)

**Locked item:** `docs/design/04-ops.md` §O-CI, the `compose-smoke` step

```yaml
      - name: Pin the image this run built
        run: printf 'services:\n  quiet-heavens:\n    image: %s:%s\n' "$IMAGE" "$GITHUB_SHA" > ci/compose.smoke.yml
```

**What happened:** GitHub Actions created the workflow named `.github/workflows/ci.yml` (a path name, not `ci`) and
every run finished with **zero jobs** and `conclusion: failure`
(<https://github.com/Atvriders/quiet-heavens/actions/runs/48605564159>). The `yaml` package reports
`Nested mappings are not allowed in compact mappings at line 93, column 14` for this line: a plain scalar that
contains `: ` sequences is parsed as a compact mapping.

**Smallest deviation:** the identical command is written as a block scalar, which accepts the same characters:

```yaml
      - name: Pin the image this run built
        run: |
          printf 'services:\n  quiet-heavens:\n    image: %s:%s\n' "$IMAGE" "$GITHUB_SHA" > ci/compose.smoke.yml
```

Nothing else in the workflow changed; `workflowGuard` still passes and now also parses the file as YAML in the tests.
