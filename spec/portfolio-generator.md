# Seeded organization portfolios

`src/engine/portfolio-generator.js` produces JSON inputs, not outcomes. No
network, clock, live GitHub data, or simulation engine is required.

```js
import { generatePortfolio, importPortfolio } from "./src/engine/portfolio-generator.js";

const town = generatePortfolio({ seed: 42, archetype: "platform", repositories: 80 });
const calibrated = importPortfolio(
  { repositories: 80, developers: 100, automation: 70, coupling: 35 },
  { seed: 42, archetype: "platform" },
);
```

## Synthetic defaults

| Archetype | Repositories | Developers | Structural assumption |
| --- | ---: | ---: | --- |
| `startup` | 5 | 8 | One team of generalists |
| `product` (default) | 16 | 48 | Deadline-oriented squads |
| `enterprise` | 750 | 2,250 | About 250 teams in nested departments, fewer shared specialists |
| `foundation` | 80 | 60 | Small, overlapping maintenance teams |
| `platform` | 48 | 96 | Heavy dependence on shared infrastructure |
| `federated` | 120 | 240 | Up to four organizations with separate runner pools and cross-organization dependencies |
| `ai` | 30 | 24 | One shared maintenance App, two additional tasks per automated repository |

The seed is an unsigned 32-bit integer (default 1). Specify either size to
scale the other proportionally, or both to control staffing independently.
Supported ranges are 1–50,000 repositories and 1–10,000 developers. Each
organization gets at least one of each. `automation` and `coupling` override
profile percentages (integers 0–100). They are sampling probabilities, not
guarantees of exact population frequencies.

Developer counts exclude Apps. The AI profile installs its App with write
access only on automated repositories. Extra tasks use the shared workflow,
sampled AI charges, and the organization's runner pool. The generated
`maturity` index (0–99) scales `components` with load. Both are synthetic
descriptors, not measurements of an imported project.

The organization size share controls both staffing and repository count.
Each team specializes in a domain; adjacent teams can share a maintainer.
The first repository in each organization is a shared infrastructure service.
Other repositories skew toward lighter workloads. The first task can depend
on earlier work, favoring the local service. One objective groups each
repository's work. Every candidate has a direct team write grant. No required
approvals or CODEOWNERS rules are generated.

Work arrives in slots 0–15 and consumes 1–6 effort slots. Automated
repositories trade lower effort for 1–5 CI slots per task. Runner capacity
scales with staff and automation; a reserve for future agent workflows
scales with CI volume. Ordinary CI consumes runner time, not agent credits.
Product deadlines are tighter for higher-priority work. Round-robin actors
focus for three slots so a one-slot context switch still leaves work time.
Changing automation alone preserves staffing, teams and base arrivals;
the AI workload expansion is intentional. Keep the same generated portfolio
for comparing scheduling policies without changing demand. Membership,
grants and work dependencies use sparse lists: at most five tasks per
repository, eleven candidates per task and one prerequisite per task.

## Import and provenance

`importPortfolio` accepts **aggregate statistics only**. Supply counts and
integer percentages for repositories with automated checks (`automation`)
and repositories depending on another (`coupling`). Compute these locally;
do not provide raw records. The importer reads only those four numbers,
ignores unrelated fields and generates fresh identifiers, skills, workload
and topology. It does not reconstruct the source organization or guarantee
anonymity for potentially identifying small counts.

`provenance` records the generator `version`, `source` (`synthetic` or
`aggregate`), seed, archetype, resolved counts and percentages. Replay the
same revision using `generatePortfolio(provenance)` for synthetic inputs or
`importPortfolio(provenance, provenance)` for aggregate inputs. Defaults and
correlations are scenario assumptions, not estimates of GitHub behavior.
