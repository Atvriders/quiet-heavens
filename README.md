# Quiet Heavens

A self-hosted browser god-game. You are the unseen maker of a small island world, and you can
reach your people only by text.

See `docs/design/` for the design, contracts, prompts and operations documents, and the build
plans under `docs/design/plans/`.

```sh
docker compose up -d
docker compose logs quiet-heavens | grep "setup code"
# then open http://<this-host>:3060
```

No `.env` file is used or needed.
