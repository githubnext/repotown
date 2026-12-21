### Every town here is simulated; your repositories change only after you opt in {#play-modes}

#### Notes

illustrative

#### Summary

Every start in the deck is a simulation in the browser that makes no GitHub repository changes, and Zen only watches. Sharing a simulated city, a separate signed-in hosted simulation, reading a public repository and following your own through a local server are opt-in modes. Ordinary writes need single-player --city-write, whose first write in each tab asks "It's for real!"; separately, a room presenter with --city-tasks can start a Copilot cloud task, which opens no pull request, then choose Create draft PR once its branch is ready.

#### Keywords

ways to play, zen mode, story camera, watch only, simulated town, levels, creative mode, config URL, synthetic repository, public repository picker, read-only, city-read, for real mode, city-write, It's for real, multiplayer, room, presenter, city-tasks, hosted sign-in, GitHub App OAuth

#### Captions

- If I open a town here and merge a pull request, does anything change on GitHub?
- No. Every start here is a simulation in your browser. Zen only watches, like a camera crew, and nothing it films is saved or written to a repository.
- Then how does my real repository, or my friends, get into a town?
- You opt in. Friends can share a simulated city, the picker reads a public repository and a local server follows yours. Ordinary writes need --city-write, and the first in each tab asks "It's for real!"
- And nothing else can write?
- One separate path: with --room --city-tasks, the presenter can start a Copilot cloud task, then choose Create draft PR once its branch is ready. Phones in the room can do neither.
- So where do I start?
- Right here. Zen replays its opening shot: Team 1 triaging issue #5. Select Zen any time to see it again; nothing on this page changes a repository.

#### Steps

- Server simulations stay unchanged: --multiplayer shares a simulated city (synthetic by default), --room lets phones join the presenter city and --hosted is a separate signed-in simulation.
- Read column: the repository picker reads a public repository anonymously; --city-read follows your repository through the server's gh. A static page cannot write.
- Written column: --city-write makes ordinary writes, and the first in each tab asks "It's for real!". Separately, with --room --city-tasks only the presenter can start a Copilot cloud task, then choose Create draft PR once its branch is ready.
- Release: back to Zen. Its story camera replays the opening shot, Team 1 triaging issue #5; select Zen any time to replay it. Nothing here changes GitHub.

#### Reading

deck

#### Visualization

slide-type: diagram
techniques: table, illustration
composition: juxtaposed
animation: progressive-reveal
devices: highlight, direct-labels
continuity: From the loop a player steers in one simulated town to who may change a real repository, then to what agents may send, merge and spend.

#### Evidence

verified: 5811f29db8b90866ce77181f53bc9b60ce93a10a 2026-12-18
code: src/runtime/serve.mjs
code: public/play.js
code: public/levels.js
code: public/examples/index.js
docs: README.md
docs: skills/repotown/references/city.md
docs: skills/repotown/references/room.md
docs: skills/repotown/references/hosted-auth-spec.md
docs: skills/repotown/references/city-server-spec.md

#### Rank

total: 75.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: a219f33440c8
rubric: 1
ranked: 2026-12-18
why: Recorded and live Zen shots make simulated triage tangible and captions explain the opt-in boundary, but the peak is a small badge in a dense matrix.
fix: Show one simulated action stopping at the GitHub boundary, separate Start cloud task from Create draft PR, and move the flag inventory to Reading.

