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

## When a world needs recovery

A world that stops after an error is marked **Paused · Check saved copies** in Worlds.
Open it to see how many saves remain and whether the newest copy can be read. Other worlds
can keep running. You can return to **Worlds** without changing the save.

**Restore saved world** loads the newest usable copy and leaves the world paused. Changes
after that save may be lost, and the server removes newer unreadable copies. Confirm only
when you want to restore. If no copy is usable, keep the world data and check your backups.

## Creating a world

The **Worlds** page shows a small map for each saved world. Open one to return to it, or choose
the new-world button to grow another island. When you return to an inhabited world, **Previously**
brings together the latest chapter, recent actions and any waiting prayers. Open a record to read
the original, or choose **Close** to watch the world. Reopen it from **Chronicle → Previously**.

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

The island fills the window. Drag to look around and scroll or pinch to zoom. The tools sit on the
left or along the bottom on a small screen. A panel opens over the map so the clock stays in reach.

| Where to look | Shortcut |
| --- | --- |
| Whole island | **I**, **Home** or **0** |
| Busiest part of the village | **V** |
| Starting meadow | **M** |
| Close view of the selected person | **P** |
| Start or stop following that person | **F** |
| Watch events as they happen | **A** |
| Hide the controls for cinema | **C** |

Try **Watch events** and then **Cinema** to see the camera pick out a birth, a prayer or a first
discovery. Tap anywhere or press **Escape** to leave cinema. Drag or zoom the map to take over
from the automatic camera.

Click a person to watch them. Repeated clicks on the same spot select people standing together.
At night a number on a hut tells you how many people are sleeping inside. Click the hut to visit them.
Select the ground at a structure’s feet to see its condition. On a busy tile, use
**Peoples → Island atlas → Buildings** to choose the structure. Click empty ground to shape a person.

Speech appears on cream paper, thoughts have dashed edges, and prayers have gold lettering.
Hover, focus or tap to read a long message. When the village is busy, the person you selected gets
space first. Dots over a head mean another person is speaking.

![World view](img/03-world.png)

### Time and speeds

Press **⏸** to pause. **Space** pauses or resumes the world when you are not typing.
Use the speed buttons or keys **1** through **5** to choose **1×**, **5×**, **20×**, **100×** or
**Max**. At 1× a day takes a minute. At Max the server runs as fast as it can.

**Forecast** opens a table of coming days with sky and wind. Turn on **Island sounds** here to
hear local wind, rain and the sound of nearby fires and the river. Sound starts off each time you
open a world. For longer stretches, choose
**Let years pass…** in the world tools.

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

Select someone to see their portrait. Choose **Follow** to keep them in view or **Talk** to
open a conversation. Select a portrait among their family or friends to visit that person.
The **Family tree** can show five generations, from grandparents through grandchildren.
It includes siblings, partners, years of death and household traditions when recorded.
Choose a relative to trace their branch,
then **Back** to return. You can still open a person's card and read their memories after they die.

The inspector includes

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
choose the spot). Pick a name and age, then set their traits or let the world surprise you.
The profile shows your choices. Their face and clothes appear once you confirm.

### Wonders

If the world's vow allows wonders, the **Wonders** group offers **rain**, **calm**, **heal**, and
**bless harvest**. They act on the selected person where a target makes sense, or on the world.
A world made under the **no wonders** vow disables these buttons; hovering explains "You vowed: no
wonders."

## The Creator panels

The world tools group conversations under **Listen**, vows and signs under **Guide**, and
records under **Remember**. **View** holds the translation and thought switches.

### Voice

Choose **Talk** on a person's card or select someone and open **Voice**. Check the portrait
to see who will hear you. At the start of a conversation, choose a suggested question to send
it straight away, or type up to 2,000 characters. **Enter** sends and **Shift+Enter** starts a
new line. You can also use the **Send** button.

For a shared thread, select **Group**, check the people you want to hear you and open the
conversation. **Listeners** lets you change the group. Choose just one listener to return to a
private conversation. Each combination has its own message history. Changing listeners clears the
draft. In messenger mode only your chosen messenger can hear you.

Your message arrives as meaning. Tick **As a commandment** to give a divine commandment.
People can answer while time stands still. Their replies appear in the thread with the original
phrasing when a translation is available.

![The Voice and the person listening](img/04-voice.png)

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

**Ledger** groups your actions by day. It keeps a permanent record of what you did.

### Charts

Follow **Faith**, **Awareness** and **Population** for the world or switch to the selected
person. In a person's history, a count of one represents that person alone. Move over a graph
or focus it and use the arrow keys to read individual observations.

Choose **Compare** to put two people’s faith on the same dates and compare their age, roles and
temperament. The solid and dashed lines follow the two portraits. Choose **Peoples** for the faith
and population of whole communities. Missing days leave gaps.

![Faith, awareness and population over time](img/06-charts.png)

### Peoples

**Peoples** lists the peoples of the world and shows **Understanding across tongues**: a matrix of
how well each people understands each other's languages. Peoples can split, drift, and merge over
generations.

### Island atlas

Open **Peoples → Island atlas**. Choose a settlement to move the camera there.

- **Peoples** colours each person by community. Outlines show recorded claims around settlements.
  Expand **Daily life and customs** for work, shared values and laws. **Trade and territory**
  lists recorded exchanges and disputes. Choose **Departure** or **Destination** to follow a journey.
- **Faith** shows individual faith on the map and a community average in the list.
  Choose a named god to see known followers, priests, prophets and offerings.
- **Languages** shows how much the selected community understands of each tongue.
  Expand **Shared words** to read its vocabulary.
- **Weather** highlights the river, lakes and fords with a reading of today's river level.
- **Buildings** lists construction sites and completed structures. Select one to see its condition,
  building progress, crop growth, herds, food stores or fire. Material counts follow deliveries.
- **Landmarks** lists the monuments, ships and artifacts marked on the map. Read their inscriptions,
  look up related events or visit the site.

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

Choose **Event records** to see the latest 200 events. Choose **Read older records** to go further
back. Search by name or place and expand an event to see what caused it, who saw it and what
happened next. When the record has a place or participants, you can visit the location or open
a person's card.

## Let years pass… (fast-forward)

Choose **Let years pass…** in the world tools. Enter a number of years from **1** to **1000** and
select **Let N years pass**. While an age runs:

- the world passes those years as one age; people live, love, fight, and die,
- their story is written into the chronicle,
- the Creator is silent — you cannot speak to them while it runs,
- the clock shows the current year and how far the age has progressed.

![Choosing the length of an age](img/10-fast-forward.png)

When the age ends, the world pauses. The summary compares the old and new populations.
Select the counts to open **Charts**, a chapter to open the **Chronicle**, or an action to
open the **Ledger**. If someone you knew has died, choose their name to read their card.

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
