# Quiet Heavens

Quiet Heavens is a self-hosted browser god-game. You are the unseen maker of a small island world,
and you can reach your people only through text. A message from you arrives inside a person as
meaning, never as sound. You never move them and never change their minds.

A tempter, the Murmur, lives in the world too and can only whisper. Over generations your words
decay into stories, idols rise, and peoples split apart. You hid a signature in the night sky and
in the riverbed. The game asks one question: will they find you?

## What's new in 2.0.0

- **Follow a life.** Pick a portrait and press **F** to follow someone across the island. Press **A**
  to follow events or **C** to watch with the controls out of sight.
- **Listen in.** People take turns, answer what they just heard and remember the conversation.
  A child knows when they're talking to a parent. Tap a speech bubble to read the whole line.
- **Ask about tomorrow.** Ask someone what they plan to do, who taught them a skill or whether
  you kept your promise. You can talk to a group, too.
- **Watch a village grow.** People tend crops and herds, share the work of building and trade
  with their neighbors. Open **Peoples → Island atlas** to find their settlements and building sites.
- **See what changed.** Trace a family through the years, read the season's story in the
  Chronicle or look back through older events in History.
- **Play in Eco.** The island has 16,224 written lines, up from 7,298 in 1.3.0. Each people has
  its own sounds for naming places and gods.

Back up your data before upgrading. Worlds, settings, data folders and exports from 1.0.0 through
1.3.0 still work. Even a 1.0.0 world that stopped with an error in 1.3.0 can play on.

## Quick start

You need Docker Engine with Docker Compose v2 (or a compatible Compose provider).

### Run the current checkout locally

From the repository root, build the source in this checkout and wait for the health check.

```sh
docker compose -f compose.local.yml up --build --wait
docker compose -f compose.local.yml logs quiet-heavens | grep "setup code"
```

Open `http://127.0.0.1:3060` and choose Eco for local play. The local project has its
own saved worlds. It leaves the published data volume alone. If port 3060 is busy,
change the host port in `compose.local.yml` and open the corresponding address.
Use `docker compose -f compose.local.yml down` to stop it and retain its saves.

### Run the published image

1. Copy `docker-compose.yml` into a folder. This file pulls the published image.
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
- Press **I** to see the whole island, **V** to find the busiest village or **M** for the meadow.
  Select a person and press **F** to follow them. Tap a speech bubble to read the whole line.
- Use **A** to watch events as they happen. Press **C** for cinema and tap to bring back the controls.
- Open a portrait to trace family and friendships. Choose **Talk** to ask about someone's life,
  even while the clock is paused. Choose **Group** to address several people in a shared thread.
- Trace a family across generations, compare two lives in **Charts**, or explore settlement names,
  languages, faith and building sites in **Peoples → Island atlas**.
- Return to a saved island through **Previously**. Turn on local weather and fire sounds in **Forecast**.
- Shape a new person on empty ground, with a name and a place in the world.
- Speak through **The Voice** as meaning, by speech or commandment. Switch to **Messenger** mode to
  speak only through a chosen person — an irreversible choice for that age.
- Answer or dismiss **Prayers**, look through the **Ledger** of your acts, read the **Covenant** your
  people have built, and read the **Chronicle** of ages.
- Use wonders (rain, calm, heal, bless harvest) where the world's vow allows them, or vow no
  wonders and let the world find its own way.
- Send the Murmur to whisper, follow spirit and faith in **Charts**, compare **Peoples** and their
  tongues, and read how original stories change as **Stories** pass between generations.
- Let 1–1000 years pass. Compare the population before and after, open a chapter of the Chronicle
  or choose the name of someone who died to read their story.

![An Eco settlement and the world controls](docs/img/03-world.png)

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

Eco runs locally and makes no AI calls. Every sentence people say, think or remember comes from
a written line. The game picks lines that fit the speaker, their relationships and what they know.
You can play offline without a key.
Eco also stands in for a paid mind that can't answer: without a key, after a failed call, or when the
day's budget is spent.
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
