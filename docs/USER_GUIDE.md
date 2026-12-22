# Quiet Heavens — Player Guide

Quiet Heavens is a god-game played in the browser against a self-hosted world. You are the unseen
maker of a small island. You never move people and never change their minds; you can only reach
them as text — meaning that arrives inside a person. A tempter called the Murmur can whisper too.
Generations pass, words decay into stories, and you watch to see whether anyone finds your signature
in the night sky and the riverbed.

## Getting in

When the server starts for the first time, it prints a one-time setup code in the container log.
Open the game in a browser, enter the setup code, and choose:

- a passphrase of at least 10 characters (and repeat it),
- how minds should think — **Rich**, **Balanced**, **DeepSeek**, **Trio**, **Eco**, or **Custom**,
- provider keys if the chosen preset needs them. Keys are write-only.

Then select **Wake the world**. After setup, visiting the game shows the login page; enter your
passphrase to reach the **Worlds** page. **Log out** is in the top bar. If you ever forget the
passphrase, the server owner can reset access (see [OPERATIONS.md](OPERATIONS.md)).

![Login screen](img/01-login.png)

## Creating a world

From **Worlds**, choose the new-world button and fill in:

- **Name** and **Seed** — the same seed and size grow the same island.
- **Size** — Small (64×64), Medium (96×96), or Large (128×128).
- **Your sigil** — pick a glyph or choose **Draw your own** and fill 6–12 cells of the 5×5 grid.
  The sigil is hidden in the night sky and riverbed for people to discover.
- **The tempter** — tick **Let the Murmur whisper** to include the tempter, give **Its name**
  (default: the Murmur), and choose whether **Stories decay over generations**.

Select **Create the world**. The world opens on its map at Year 1, Spring, Day 1, with no people
yet. Use **Shape a person** (below) to make its first founders; by default the creation window
closes after the first birth, so shape the founding generation before then.

![New world wizard](img/02-new-world.png)

## The world screen

The island fills the window. Drag it to look around, scroll or pinch to zoom, and press **M** to return
to the meadow. **Home** shows the whole island. The tools sit on the left or along the bottom on a
small screen. A panel opens over the map so the clock stays in reach.

Click a person to watch them. Repeated clicks on the same spot select people standing together.
At night a number on a hut tells you how many people are sleeping inside. Click the hut to visit them.
Click empty ground to shape a person.

Speech appears on cream paper, thoughts have dashed edges, and prayers have gold lettering.
Hover, focus or tap to read a long message. When the village is busy, the person you selected gets
space first. Dots over a head mean another person is speaking.

![World view](img/03-world.png)

### Time and speeds

The time bar at the bottom controls the clock:

- **⏸** pauses and resumes; **Space** toggles pause when you are not typing in a field.
- **▶** — 1× (1 day per minute).
- **▶▶** — 5×.
- **▶▶▶** — 20×.
- **⏩** — 100×.
- **Max** — as fast as the server can run.
- Keys **1**–**5** select speeds 1–5 directly.

**Forecast** opens a table of coming days with sky and wind. **Let years pass…** opens fast-forward
(see below).

The world stops by itself when something happens that you may want to answer: somebody prays to you or
dies, people leave to live on their own, or somebody discovers what nobody else knows. A banner under
the map then says what it was, for example `Paused: Ash prayed to you.`

- **Go on** (or **Space**) continues at the speed you had.
- **Read the prayer** opens **Prayers** at that prayer.
- **Don't stop for this again** turns that kind of pause off and continues.

**Settings → When the game pauses by itself** has a switch for each of the eight kinds. While the world
stands still you can still talk to people, and they answer.

### How people live

People look after themselves; you never have to feed them or send them to bed.

- **By day** they fetch water and food, gather what they have a use for, build, make tools, teach each
  other, look after their children and explore the island.
- **In the evening** they sit together round the nearest hearth, and from about nine o'clock until dawn
  they sleep, under a roof if there is one near.
- **In the morning** they may plan their day. The plan and what became of each step are in the inspector:
  `(now)`, `(done)` or `(not today)`.
- **Winter** is the hard season: they need a roof, a fire and food in hand. A young people learns this in
  its first years, but a long drought or a bad winter can still kill.

### Watching a person

Click a person on the map to open the inspector. It shows:

- their name and current action,
- needs,
- **Temper**, **Knows**, **Carrying**, **Bonds**,
- **Mind** (level of detail and current plan), **Recent thoughts**, and **Memories**,
- **Belief** — their conception of the voice, its components, faith, trust, awareness, sightings,
  and rules,
- **Culture** — roles, influence, and devotions.

The **Translate** toggle shows English translations alongside what people say; **Thoughts** toggles
visible thoughts. Both are remembered in settings.

### Shaping a person

Select **Shape a person** to create a new person at the meadow (or click empty ground on the map to
choose the spot). Give the person a name and confirm. You cannot change their mind or move them
afterwards.

### Wonders

If the world's vow allows wonders, the creator bar offers **rain**, **calm**, **heal**, and
**bless harvest**. They act on the selected person where a target makes sense, or on the world.
A world made under the **no wonders** vow disables these buttons; hovering explains "You vowed: no
wonders."

## The Creator panels

Open these from the creator bar under the map.

### Voice

Select a person on the map, then open **Voice** to speak to them. Your message arrives as meaning,
not sound. Type up to 2,000 characters in the box and press **Send**. Tick **As a commandment** to send it as a divine
commandment rather than ordinary speech. A typing line appears while someone is answering; replies
appear in the thread, with the original phrasing shown when translation is available. Nothing said
here forces a person's mind.

People answer what they understood. If somebody says that they can't follow you, write it in other words
and ask one thing at a time.

Plain questions get plain answers: a name, an age, how they feel, what they need, what they are doing, where
they live, their family and friends, or how they get on with somebody you name. Short ones are fine, too:
"Hungry?" or "Need anything?" In Eco the answer is always what is true in the world, and an AI mind is told the
same facts.

### Prayers

**Prayers** is an inbox of open prayers. Each prayer shows the person's need and place context.
**Answer** opens **Voice** with the person who prayed; **Dismiss** puts the prayer away. Prayers are how
people reach toward you.

### Covenant

**Covenant** shows the rules your people have built — their mode, action, and whether a rule is
treated as checked or kept as a story.

### Vows

**Vows** shows what you promised when you made the world. You can still change *No wonders* and *World,
not people*, and choose whether anyone may hear you; the Ledger records every change.

### Ledger

**Ledger** lists everything you have done in this world, in order. Nothing can be removed from it.

### Charts

**Charts** plots faith over time for the world and for the selected person.

### Peoples

**Peoples** lists the peoples of the world and shows **Understanding across tongues**: a matrix of
how well each people understands each other's languages. Peoples can split, drift, and merge over
generations.

### Stories

**Stories** shows original stories and how each holder's version has changed. Fidelity values show
how far a retelling has drifted from the original — or whether it has decayed with the
generations.

### Murmur

**Murmur** shows whether the tempter is awake, how much pressure it is under, and its recent
whispers with delivery status and effect on faith. **Open thread** lets you speak with the Murmur
directly. It has moods, and what you write moves them: threats make it defiant, praise amuses it,
questions make it curious, kindness makes it weary. The Murmur can only whisper; people may perceive a
whisper or it may dissolve unheeded.
The Murmur's name and daily whisper budget are chosen when creating the world.

### Messenger

**Messenger** controls how you may address the world:

- **Anyone may hear me** — your Voice can reach people directly.
- **Speak only through a messenger** — choose a living person to carry your words. The choice is
  shown as `Age N · messenger: Name` (or `no messenger yet`) and **cannot be undone** for that age;
  confirm carefully. In this mode you speak through the chosen messenger rather than directly to
  everyone.

Switching address mode and choosing a messenger is a vow; the Messenger panel makes the
irreversibility clear before you confirm. A refusal from the server (for example, trying to change
a locked messenger) is shown to you.

### Chronicle

**Chronicle** reads the history of the world and its ages. Entries are added as ages pass and as
the world changes; **Load older** brings earlier entries into view.

## Let years pass… (fast-forward)

Choose **Let years pass…** in the time bar. Enter a number of years from **1** to **1000** and
select **Let N years pass**. While an age runs:

- the world passes those years as one age; people live, love, fight, and die,
- their story is written into the chronicle,
- the Creator is silent — you cannot speak to them while it runs,
- a progress bar reports the era and the current year; **Close** is disabled until it finishes.

When the age ends, the world is paused and you can open the Chronicle to read what happened, or
continue shaping the next age. The people of the new age have homes, tools and some food in hand, and
live in settlements of about fifty.

## Settings

Open **Settings** from the top bar:

- **AI presets** — Rich, Balanced, DeepSeek, Trio, Eco (no AI, no cost), or Custom. Each preset
  card shows an estimated cost per hour; prices are defaults and should be verified with your
  provider.
- **Keys** — write-only provider keys (Anthropic, DeepSeek, OpenAI-compatible). Once saved, only
  the last four characters are displayed. Keys are never sent back to the browser.
- **Custom routes** (Custom preset) — choose the provider and model for the **smart**, **fast**,
  and **bulk** tiers.
- **Budget** — daily cap in USD, reserve for your conversations (%), max focal minds, and max
  active minds.
- **Eco** — **Everyone is focal in Eco (no request limit)** and **Typing delay before a reply**.
- **When the game pauses by itself** — one switch for each kind of news that may stop the world.
- **Network** — for reverse proxies and tunnels: **Trust proxy**, **Trusted proxy addresses**, and
  **Allowed origins**.
- **Test connection** — test a tier's provider; **Save settings** stores changes.

![Settings](img/11-settings.png)

Eco mode makes no paid AI calls and costs nothing. If a tier lacks a usable key it runs in Eco
rather than switching to another paid provider; the AI status on the world page reports this. Eco also
answers when a provider fails or the day's budget is spent, so nobody falls silent.
Switching presets keeps memories.

## Vows at a glance

- **No wonders** — wonders are disabled for worlds created under this vow; the wonder buttons show
  "You vowed: no wonders."
- **Address mode** — set in Messenger: *Anyone may hear me* or *Speak only through a messenger*.
  Choosing a messenger locks that choice for the age and cannot be undone.
- **Ledger** — records everything you do as Creator, including changes to your vows.
- **Covenant** — the rules the people themselves have built.
