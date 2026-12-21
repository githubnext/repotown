### Find your way around a new town with Clover {#clover-meet}

#### Notes

illustrative

#### Summary

Clover’s built-in commands and Browse help players learn the controls and find work without signing in, downloading a model or using Copilot credits.

#### Keywords

console, slash commands, /help, /controls, keyboard shortcuts, minimap, saved searches, open issues, local

#### Captions

- I just arrived. Do I have to know what to ask before I can get help?
- Press slash to see the menu. The help command explains how to send a message, and the controls list tells you which key brings up the minimap.
- What if I just want to see which issues are open?
- Press Alt+K in chat to browse saved searches. Each entry shows a count, without asking a model.

#### Reading

[
  {"type":"text","text":"In the synthetic Night Train town, choose Play. T opens chat and / opens the command menu. Send /help by itself for examples, then /controls for shortcuts. Press Enter to send each command. N toggles the minimap while playing."},
  {"type":"text","text":"Press Alt+K in chat to browse saved searches. Filter by “open” to see two open issues and one open pull request. Or type /clover open and select a saved search in chat. Both work without AI. Shift+Esc returns to the slides."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/play.js
code: src/engine/clover.js
code: src/engine/ui/shortcuts.json
code: src/engine/ui/action-browser.js
code: src/engine/ui/hud.json
docs: skills/repotown/references/city.md

#### Rank

total: 75.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 35e7b0155ffa
rubric: 1
ranked: 2026-12-18
why: The open issue count reads like a third command rather than the payoff.
fix: Show Play and the slash menu first, then reveal the open issue count. Title: Find open issues without asking a model.

