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

Open **Wonders** and look under **Sky**, **Water**, **Land** or **People**. Each card
shows how often you have used that wonder. Read the card before you press its button.
Some wonders take effect straight away. Others ask you to choose a place on the map,
choose a person or confirm that you mean it. **Open Vows** lets you check a promise
that keeps you from using a wonder.

![The Wonders panel and the island](img/13-wonders.png)

| Group | Wonder | What happens |
|---|---|---|
| Sky | Rain | It rains tomorrow, whatever the sky looked like. |
| Sky | Calm | Today's storm or rain stops. |
| Sky | Storm | A storm breaks at once and lasts until tomorrow night. It wears down roofs and fills the river. |
| Sky | Dry spell | No rain for 30 days. Little grows, and the river sinks until its bed lies open. |
| Sky | Dark noon | The next noon turns dark for three hours, and the stars come out, your sign among them. |
| Sky | Guiding light | A light stands over this place for five nights. The curious walk there to see what is under it. |
| Sky | Rainbow | A rainbow stands over the island until evening. Whoever sees it feels lighter and less afraid. |
| Water | Spring | Fresh water comes out of the ground here and never dries up. |
| Water | Dry way | For one day people can walk through the river. In a flood, a path opens from the chosen person to the nearest larger dry land. |
| Water | Great water | After the days you choose, the sea climbs over the land, stays, and goes back. Nobody is told unless you tell them. |
| Water | Send the water back | The water stops rising and leaves the land within three days. |
| Land | Bless the harvest | Fields give half as much again until the season ends. |
| Land | Plenty | Everything wild within 8 tiles is full again: berries, fruit, roots, grain, eggs and fish, even in winter. |
| Land | Winter fruit | A tree stands here from now on and bears fruit in every season. |
| Land | Call a herd | The nearest wild deer or goats come to this place. If none are left alive, a pair comes from nowhere. |
| Land | Turn the wolves | Every pack leaves the places where people live and stays away for 20 days. |
| Land | Lightning | Lightning strikes this place. It sets fire to grass and wood, breaks a building and splits an idol. It never hits a person. |
| Land | Shake the ground | The ground shakes within 10 tiles. Buildings are damaged, nobody is killed, and stone and clay come to light. |
| People | Heal | The chosen person is well at once. With nobody chosen, somebody who is ill. |
| People | A child | The chosen person and their partner will have a child, if their bodies allow it. |
| People | Open their eyes | The chosen person understands the next thing they were close to: fire, baskets, clay, writing. |
| People | A dream | You choose a picture, and the person dreams it tonight. A dream shows; it does not command. |
| People | Shield | For ten days no illness, no stone and no cold can harm the chosen person. |

### The counter

Open **Interventions** to see how often you have stepped in. Wonders, moving a sign, making the
Herald and sending an idea all count. Choose a row to see just that kind of act under **What came of it**.
Choose **Show all** to go back. Where a name or **Show on map** appears, you can visit
the person or place. If an older world has lost some details, its total still includes
the acts whose kind is unknown.

![The tally and what came of each act](img/14-counter.png)

### The great water

**Look at the land first.** Open **Wonders → Water → Great water**. Compare the three
maps with the places people live. **The shores** leaves the meadow dry. **The lowlands**
covers about two thirds of the land. **Everything but the heights** leaves very little
dry ground. Check how many people know, how long their food might last and how many
places they have in refuges. Choose 10, 40 or 120 days and confirm to start the count.

**Give them time.** Calling the water tells nobody. Before you call it, open **Voice**
and tell one person or choose **Group**. Try “The sea will rise. Build a ship and take
food to high ground.” People can pass the warning along. While you wait, **Tell them**
opens a conversation with everyone still alive. If you vowed to speak only through a
messenger, tell the messenger. The strip above the map counts people who know.
Children under six are too young to understand the warning.

**Watch the preparations.** Someone who believes the warning may start work on a great
ship or a high house, carry food uphill or stay home. Open a person's card to see what
they know and what they decided. Food and fresh water matter even on dry ground.

![The water climbing over the island](img/15-rising.png)

**Find a refuge.** A great ship can take 30 people. A high house has room for 40.
Tap the roof or hull on the map, or open **Peoples → Island atlas → Buildings**. The card
shows the owner, who is inside and how many people were turned away. The owner
chooses whom to admit. You can ask “Please open the door to everyone.” They can still
refuse, and a full ship has no more places. Whoever is sent away looks for another door
nearby.

![A great ship and the people aboard](img/16-ship.png)

**Follow the water.** Select a count to visit the places it describes. Press again to
visit another. While the water is still to come you can **Call it off**. Once it rises
you can **Send the water back**. It takes time to recede. Watch for ships coming to rest
and people going ashore once their homes are dry. The muddy edge on the land shows how
high the water reached. Open **Chronicle → History** to read how it ended. **Lost** counts
deaths from drowning, hunger, thirst and cold from the moment the water starts rising.
Someone who died of illness during those days can be missing from the village without
appearing in that count.

## The Creator panels

The world tools group conversations under **Listen**, vows and signs under **Guide**, and
records under **Remember**. **View** holds the translation and thought switches.

### Voice

Open a person's card and choose **Talk**. Check the portrait and name before you speak.
Choose a suggested question to send it, or write your own. **Enter** sends, **Shift+Enter**
starts a new line and **Send** works on a phone. You can write up to 2,000 characters.
People hear the meaning of your words. They can answer even while the island is paused.

Try **What are you doing?** and follow up with **Why?**. The next suggestions change with
the answer. If you ask about yesterday, try **Who was with you?** or **Where was that?**
You can ask about a person by name, too. A child may know very little about a neighbour,
and someone on the first day has nothing to tell you about yesterday. If an answer misses the
point, ask one thing at a time and use the person's name in place of “them”.

![A private conversation with questions to try next](img/17-conversation.png)

#### Things to try

Use the names of people on your own island.

| You could say | What to listen for |
| --- | --- |
| How old are you? | A child's answer sounds different from an elder's. |
| Hungry? | Find out how they feel right now. |
| Who are your parents? | Try asking about one of them by name. |
| What did you do yesterday? | A day's work or an event they remember. |
| Why? | The reason behind the last answer, when they know it. |
| Who did you argue with? | Find out which neighbour to ask next. |
| Make up with Elm, please. | See whether both people will agree. |
| Gather some wood for me, please. | Watch for a report when they get back. |
| Go fishing, please. | They might tell you they never learned how. |
| Build me a temple. | Find out what the builders know and what is already under way. |
| A storm is coming. | People who heard you will watch the sky. |
| I promise I will send rain. | Look above the conversation for your promise. |
| If I send rain, will you build a boat? | Wait for an agreement before you send the rain. |
| If you go fishing, I will send rain. | Listen for their return, then keep your end of the deal. |
| Do you trust me? | Ask why. They may remember something you said or did. |

#### When someone goes for you

Read their answer before you close the conversation. They can refuse, agree to go now,
or tell you they'll go tomorrow. The line below their name shows the errand. **Start time
again** so they can do the work. Others may help with a building. Its card tells you who
began it for you.

Changed your mind? Tell them “Never mind” or “You don't have to go fishing”, and they
leave it.

Go on exploring. When someone reports back, choose **Listen** beside their portrait to
open the conversation. They can tell you what stopped them, too. The number on **Voice**
counts conversations with something new. Open **All conversations** to catch up, even
if the notice has gone. Each browser remembers what you've read there.

![Someone has returned with news while the conversation is closed](img/18-return.png)

People sometimes ask you for advice. If someone asks whether to share food or go and
make peace, **Yes** encourages them to try it. **No** leaves it alone. These choices are
available for a day. If they go, they'll come back to tell you how it went.

#### Warnings, promises and deals

“A storm is coming” gives people a warning. To bring the storm yourself, open
[Wonders](#wonders) and choose **Storm**. A storm that comes on its own also counts.
Weather already under way when you spoke doesn't count. If you say “tomorrow”, they
wait through tomorrow. Watch for one notice saying what happened and how many heard you.

“I promise I will send rain” gives your word. In a deal, listen for who agreed to go
first. Someone who doubts you may ask you to begin. Look above the messages to see
what is still open between you. Keeping your word can win trust. Breaking it or speaking
cruelly can cost you that trust, and an apology may matter later.

#### Making peace

When two people fall out, look for the dark scribble between them. Open either person's
card and look under **Family and bonds** to find the other person's name, when it started and
what it was about. Ask one of them to make up with the other by name. Give them time
to meet. The other person can say no. They may also make peace on their own.

![A quarrel and its cause on a person's card](img/19-quarrel.png)

#### Speaking to more than one person

Choose **Group**, check the listeners and open the conversation. Use **Listeners** to
change the group or pick one person to speak privately. Each group has its own history.
Changing listeners clears your draft. A warning to the whole village can bring many
replies, so check **All conversations** if you miss one.

Tick **As a commandment** when you mean to give a rule. Under the messenger vow, only
your messenger can hear you. For a conversation with the tempter, open [Murmur](#murmur)
and choose **Open thread**.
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

- **No wonders** — wonders are disabled for worlds created under this vow. Open **Vows** to change it.
- **Address mode** — set in Messenger: *Anyone may hear me* or *Speak only through a messenger*.
  Choosing a messenger locks that choice for the age and cannot be undone.
- **Ledger** — records everything you do as Creator, including changes to your vows.
- **Covenant** — the rules the people themselves have built.
