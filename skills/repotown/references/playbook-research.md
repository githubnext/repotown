# Research behind typed playbooks

What should a player be able to put in a rule, and what happens when it
matches? Those are different questions. The editor can tell that **Investigate**
needs a pull request, but only the running town knows whether there is a
failure to investigate and a resident free to claim it.

## What is specific to RepoTown

RepoTown combines the ideas below in a reversible view of the existing
[playbook declaration](playbooks.md#author-a-portable-playbook). The manifest
validator (`definePlaybook`) remains the authority. The editor projects its
queries, metrics and rules into a typed directed acyclic graph (DAG). A
reference connects contributions by ID, not by position on the screen.

For example, in the investigation starter:

- `open` selects open PRs. `red` filters `open` to those with failing checks.
- `risk` compares the counts of `red` and `open`. The rule uses `risk` for
  its threshold and **the same** `red` for its targets.
- A compact rendering can say **When more than 25% of open PRs fail checks,
  offer to investigate failing PRs**. That sentence is a summary, not the
  storage format. Editing tiles and returning to JSON must preserve shared
  references and details such as cooldown and outcome weights.

The contribution is the combination of this graph, context-sensitive tile
choices and compact rendering over one JSON contract. Round trips concern
the declaration, not whitespace or spelling out defaults. Neither the
manifest's constraints nor the scheduler's ranking and reservation policies
originate in this editor. The sources below motivate design choices; they
do not establish that this combination is easier to use or formally verified.

## Giving rules a visual vocabulary

### Kodu — make the condition and action readable together

Matthew MacLaurin (2011). [The Design of Kodu: A Tiny Visual Programming
Language for Children on the Xbox 360](https://doi.org/10.1145/1926385.1926413).
ACM SIGPLAN–SIGACT Symposium on Principles of Programming Languages (POPL).
**Invited talk paper**, not counted here as a peer-reviewed research paper.

Kodu presents a rule as an arrangement of primitives such as sensors,
filters and actuators. RepoTown borrows the **When / Do** reading order:
compare a metric with a threshold, then name an action and its targets.
The condition is optional. **Do** describes an offer, not a command that
immediately changes the town.

### TileCode — show the relevant context in little space

Thomas Ball, Shannon Kao, Richard Knoll and Daryl Zuniga (2020).
[TileCode: Creation of Video Games on Gaming Handhelds](https://doi.org/10.1145/3379337.3415839).
ACM Symposium on User Interface Software and Technology (UIST).
**Peer-reviewed conference paper.**

TileCode expresses a sprite's local context and response visually on a
handheld screen. RepoTown puts the distinguishing context next to the
action: **failing open PRs**, not just a query ID. Here context comes from
following query references, not matching nearby map tiles. Adjacency and
collisions have no meaning in the playbook.

### MicroCode — edit one part of a compact rule

Kobi Hartley, Elisa Rubegni, Lorraine Underwood, Joe Finney, Thomas Ball,
Steve Hodges, Peli De Halleux, James Devine, Eric Anderson and Michał Moskal
(2024). [Meet MicroCode: a Live and Portable Programming Tool for the BBC
micro:bit](https://doi.org/10.1145/3628516.3656995). ACM Interaction Design
and Children (IDC). **Peer-reviewed conference paper.**

MicroCode uses visual When–Do tiles for live programming on the device.
RepoTown borrows the small unit of editing: choose a part of a rule, such
as its target, and see choices for that position. Unlike live programming
on the micro:bit, changing a draft does not activate it. The study of
children and teachers is not an evaluation of RepoTown.

### AgentSheets — separate observations from actions

Alexander Repenning and James Ambach (1996). [Tactile Programming: A Unified
Manipulation Paradigm Supporting Program Comprehension, Composition and
Sharing](https://ieeexplore.ieee.org/document/545275). IEEE Symposium on
Visual Languages. **Peer-reviewed conference paper.**

In AgentSheets' Visual AgenTalk, conditions and actions are manipulable
objects that fit into different parts of an IF–THEN rule. RepoTown likewise
distinguishes observing a check result from offering to investigate it.
The player can assign a whole playbook to a resident; placing it in an
inventory slot neither executes a command nor gives it precedence.

### Wendoo — give tiles domain types

Eric Anderson (2026). [Wendoo Language](https://github.com/wendoo-lang/wendoo-lang/blob/885e4c283077d4ecf959db3b903090d5b1b5abae/README.md).
`wendoo-lang/wendoo-lang`, GitHub, revision of 6 December 2026.
**Software implementation and project documentation**, not a research paper.

Wendoo composes typed tiles into WHEN/DO rules and lets hosts define types,
sensors and actuators. RepoTown uses a fixed repository vocabulary instead:
an issue query fits **Code** or **Delegate**, not **Review**. The editor
does not import Wendoo's compiler, virtual machine or host extension model.

## Deciding which tiles fit

### Syntax-directed editing — start with the slot

Tim Teitelbaum and Thomas Reps (1981). [The Cornell Program Synthesizer:
A Syntax-Directed Programming Environment](https://pages.cs.wisc.edu/~fischer/papers/synthesizer.pdf).
*Communications of the ACM* 24(9), 563–573. **Peer-reviewed journal article.**

The Synthesizer uses a grammar to guide structural edits with templates
and placeholders. In RepoTown, a rule's `when.metric` position calls for
a metric reference, not an action or arbitrary text. A grammar alone
cannot tell whether a named contribution exists or creates a cycle;
the validator checks the whole graph.

### Static types — compare what a slot expects with what a tile supplies

Cyrus Omar, Ian Voysey, Michael Hilton, Jonathan Aldrich and Matthew A.
Hammer (2017). [Hazelnut: A Bidirectionally Typed Structure Editor
Calculus](https://doi.org/10.1145/3009837.3009900). ACM SIGPLAN Symposium
on Principles of Programming Languages (POPL). **Peer-reviewed conference paper.**

Hazelnut gives incomplete terms with holes a static meaning and relates
expected and inferred types during edits. RepoTown uses the narrower idea
of checking an expected target kind against the kind inherited through
`from`. It does not implement the hole calculus or inherit its proofs.
An incomplete tile value can remain editable without being a valid playbook.

### Refinements — distinguish a kind from a restriction on its values

Patrick M. Rondon, Ming Kawaguchi and Ranjit Jhala (2008).
[Liquid Types](https://ranjitjhala.github.io/static/liquid_types.pdf).
ACM SIGPLAN Conference on Programming Language Design and Implementation
(PLDI). **Peer-reviewed conference paper.**

Liquid Types refines base types with predicates. In RepoTown, `red` is
still a query for PRs, with the additional restrictions inherited from
`open` and imposed by `checks: "failure"`. Two PR queries have compatible
kinds for a ratio; that alone does not prove the numerator is a subset
of the denominator. Deriving `red` from `open` makes that relationship
explicit. RepoTown uses fixed filters and bounds, not general predicate
inference or a theorem prover.

## Why a matching rule might not win

David “Rez” Graham (2013). [An Introduction to Utility Theory](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter09_An_Introduction_to_Utility_Theory.pdf).
In Steve Rabin (ed.), *Game AI Pro: Collected Wisdom of Game AI
Professionals*, chapter 9, CRC Press. **Practitioner book chapter**, not
treated as peer-reviewed research.

Utility-based behavior selection compares candidate actions using scores
that depend on context. RepoTown's existing board ranks eligible offers
for each resident. Priority contributes to the score; a higher priority
cannot make an ineligible reviewer eligible. The editor explains that
distinction without changing eligibility, scoring, tie-breaking or claims.
The chapter does not supply RepoTown's coefficients or validate them as a
model of real developers.
