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

## 2. P3.4: the stable-prefix digit test cannot hold against the locked verbatim text (2026-12-10, P3.4)

**Locked item:** `docs/plans/P3-minds.md` §P3.4 tests: "it matches `/^[^0-9]*$/`
(no digits)"; against `docs/03-prompts.md` P-STABLE-HUMAN, which is **verbatim**
and holds the digits `20` ("at most 20 words per line"), `-1`, `0` and `1`
(the stance scale).

**What happened:** the two locked items contradict each other. The contract beats
the plan, so `STABLE_HUMAN` is copied verbatim and the digit rule is kept in its
intended form: the rendered stable prefix must not contain anything volatile.

**Smallest deviation:** the test asserts (a) the stable block rendered for two
different humans in two different worlds is byte-identical, (b) it equals the
locked constant exactly (so nothing volatile is appended), and (c) the only
digit runs in it are the frozen ones `{0, 1, 20}`. Every other P3.4 test is
unchanged.
