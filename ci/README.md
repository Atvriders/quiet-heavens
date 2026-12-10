# ci/

The `compose-smoke` job generates `ci/compose.smoke.yml` from the image this run built and lists it in .gitignore, so no generated file is committed.

`ci/smoke-features.txt` lists every capability the smoke test must exercise; a unit test keeps it in sync with the server's reported features.
