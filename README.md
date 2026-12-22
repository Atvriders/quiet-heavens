# Quiet Heavens

Quiet Heavens is a self-hosted browser god-game. You are the unseen maker of a small island world,
and you can reach your people only through text. A message from you arrives inside a person as
meaning, never as sound. You never move them and never change their minds.

A tempter, the Murmur, lives in the world too and can only whisper. Over generations your words
decay into stories, idols rise, and peoples split apart. You hid a signature in the night sky and
in the riverbed. The game asks one question: will they find you?

## What's new in 1.2.0

- **World, not people:** a new vow forbids changing people while allowing
  changes to the world; an **Interventions** counter in the stats bar records
  every miracle, moved sign, the Herald and each Herald idea.
- **Signs:** move a thing with a history — a stele, idol or keepsake — and let
  those who knew it recognise it where it now stands; signs seed wonder,
  awareness and trust.
- **The Herald:** make a being of light that carries one exact idea a night to
  one person as their own thought; the person decides what to do with it, and
  the Murmur notices.
- **Recitation and copies:** settlements keep a dead messenger's inscription
  and read it aloud at dawn; scribes copy it onto clay tablets, and checking a
  copy can find a drifting error and restore the original words.
- **A closed canon and rescue:** a people who think the voice has said
  everything may denounce a new messenger; a crowd can form, and sympathisers
  can pull the messenger out.
- **Kingdoms:** ruling houses with a divine-right claim, succession, neighbours
  made servants in hard times, spring tribute for the temple, missionaries to
  other peoples, and a king's hunt for a fugitive messenger.
- **The ship and the tablet:** build a great ship on dry land — it floats and
  carries 30 when water reaches it — and copy inscriptions onto portable clay
  tablets.
- **On the map and in the panels:** ship and tablet pins, the kingdom and king
  in Peoples, servant and temple-servant status in the Inspector, the hunt's
  state on the Messenger panel, Signs and Herald controls, and Ledger and
  Chronicle entries for every round-3 event.
- **Eco, round 3:** the hand-written 5,968-fragment corpus now covers the
  round-3 events, reactions, decisions and chronicle frames, with the eight new
  P-DECIDE decisions wired and provenance checked by `npm run eco:check`.

## Quick start

You need Docker Engine with Docker Compose v2 (or a compatible Compose provider).

1. Copy `docker-compose.yml` into a folder (or use this checkout).
2. Start the container:

```sh
docker compose up -d
```

3. Read the one-time setup code from the container log:

```sh
docker compose logs quiet-heavens | grep "setup code"
```

4. Open `http://<host>:3060` in a browser, enter the setup code, choose a passphrase of at least
   10 characters, choose how minds should think, and finish setup. The setup code is generated
   fresh on each boot until setup is complete.

**No `.env` file is used or needed.** There are no environment variables to edit and no secret
files to create. Port mapping lives in `docker-compose.yml` (change the left-hand port number if
3060 is taken). Settings, encrypted AI keys, worlds, and sessions live in the named volume
`quiet-heavens-data` at `/data`. For day-to-day operation, backup, restore, upgrades, reverse
proxies, and passphrase recovery, see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## What you can do

- Create worlds with a name, seed, size, sigil, and optional Murmur; choose whether stories decay
  over generations.
- Watch a living island: people are born, learn, form bonds, split into peoples, build, argue,
  pray, and die. Click a person to inspect their needs, mind, beliefs, culture, and memories.
- Shape a new person on empty ground, with a name and a place in the world.
- Speak through **The Voice** as meaning, by speech or commandment. Switch to **Messenger** mode to
  speak only through a chosen person — an irreversible choice for that age.
- Answer or dismiss **Prayers**, look through the **Ledger** of your acts, read the **Covenant** your
  people have built, and read the **Chronicle** of ages.
- Use wonders (rain, calm, heal, bless harvest) where the world's vow allows them, or vow no
  wonders and let the world find its own way.
- Send the Murmur to whisper, follow spirit and faith in **Charts**, compare **Peoples** and their
  tongues, and read how original stories change as **Stories** pass between generations.
- Let years pass in a single fast-forward age (1–1000 years). The Creator is silent while an age
  runs; the people live, love, fight, and die, and their story is written into the chronicle.

See the full player guide in [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

## AI choices and cost

Minds can run on paid model providers or on **Eco**, which uses pre-written local minds and costs
nothing. Choose a preset at setup or any time in **Settings → AI presets**. Keys are entered in the
browser, are write-only, and are stored encrypted in the data volume — never in this repository or
in a `.env` file.

| Preset | Smart tier (conversation and reasoning) | Fast tier | Bulk tier | Default estimate at 1× · 6 focal minds |
| --- | --- | --- | --- | --- |
| Rich | Claude Opus 5.5 | Claude Opus 5.5 | Claude Opus 5.5 | ≈ $33/hour |
| Balanced | Claude Opus 5.5 | Claude Haiku 5.5 | Claude Haiku 5.5 | ≈ $1.50/hour |
| DeepSeek | DeepSeek V4 Pro | DeepSeek Flash | DeepSeek Flash | ≈ $0.64/hour (before peak pricing) |
| Trio | Claude Opus 5.5 | Claude Haiku 5.5 | DeepSeek Flash | ≈ $1.40/hour |
| Eco | Eco | Eco | Eco | $0 — no API calls |
| Custom | choose a provider and model per tier | per tier | per tier | your choice |

The preset estimates use these default per-million-token prices (input / cached input / cache
write / output):

| Model | Input | Cached input | Cache write | Output |
| --- | --- | --- | --- | --- |
| `claude-opus-5-5` | $4 | $0.20 | $5 | $20 |
| `claude-sonnet-5-5` | $2 | $0.10 | $2.50 | $10 |
| `claude-haiku-5-5` | $0.10 | $0.01 | $0.125 | $0.50 |
| `deepseek-flash` | $0.14 | $0.0028 | $0.14 | $0.28 |
| `deepseek-v4-pro` | $0.435 | $0.003625 | $0.435 | $0.87 |

How the estimate is calculated:

```text
per-request cost = (2,000 × cached-input price + 1,000 × input price + 700 × output price) / 1,000,000
cost per hour   = Σ over tiers (tier share × 30 requests/minute × 60 minutes × per-request cost)
```

The starting tier shares are 0.02 smart, 0.55 fast, and 0.43 bulk. Once a world runs, its measured
request shares replace those starting shares in the estimate. Prices are defaults: **verify with
your provider**. DeepSeek's peak-hour double charge is not modelled, and the estimate assumes six
focal minds at 1× speed.

Spending is limited by the daily cap (default **$3**), with a reserve (default **20%**) kept for your
own conversations. The default budget also sets at most 6 focal minds and 18 active minds. If a
tier has no usable key, that tier runs in Eco rather than silently switching to another paid
provider; the world page says so in the AI status. You can change presets at any time; memories are
kept. A Custom preset can route each tier to Anthropic, DeepSeek, an OpenAI-compatible endpoint, or
Eco.

## Eco mode

Eco makes no paid AI calls and costs nothing. Minds are composed locally from pre-written corpora
and deterministic templates, with the same memory, belief, language, and conversation schemas as
paid minds. Use it for an offline or zero-cost world, and to try the game before entering any key.
In **Settings → Eco** you can make everyone focal (no request limit) and toggle the typing delay
before a reply. The cost table's Eco row is always $0.

## Documentation

- [Player guide](docs/USER_GUIDE.md) — creating worlds, every panel, vows, the Messenger, and
  fast-forward.
- [Operations](docs/OPERATIONS.md) — install, upgrade, backup, restore, passphrase reset, reverse
  proxy and tunnel setup, costs, and the CLI.
- [Security policy](SECURITY.md) — how secrets, sessions, keys, and headers are handled.
- [Changelog](CHANGELOG.md) — release history.
- `docs/design/` — design, contracts, prompts, and operations source documents.

## Inspiration and originality

Quiet Heavens was inspired by the premise of the YouTube animated series "The God Window" by the
channel Godview: a working version of that simulator. The series is scripted fiction; nothing in it
runs. Quiet Heavens makes the mechanics real and reproduces mechanics only, never expression. It
uses no names, characters, dialogue, artwork, palette, UI layout, logos, or story beats from the
series. The tempter defaults to "the Murmur", people are named by the player or generated, and
forbidden-object rules are the player's own commandments. The look is its own. This project has no
affiliation with the series.

## License

MIT. See [LICENSE](LICENSE).
