# Accessibility

RepoTown aims to make its interactive GitHub-workflow simulation usable by
people with different access needs. Accessibility is ongoing work; this page
describes current support and how to report barriers.

## Current support and priorities

- The city includes a keyboard- and screen-reader-accessible building list.
  When WebGL is unavailable, the city falls back to the HUD and this list.
- The game responds to the system's reduced-motion preference. Camera movement
  and visual effects are reduced while the simulation continues to run.
- We prioritize keyboard operation, clear focus and control names, meaningful
  non-color cues, readable contrast, and alternatives to information shown
  visually in the city.

## Known limitations

RepoTown's city is a visual, interactive 3D scene, and some activity is shown
through spatial layout or animation. The building list and HUD provide
alternatives for important city information, but they may not expose every
visual detail or interaction. Accessibility coverage is not yet complete, and
we do not claim full WCAG conformance.

## Reporting an accessibility barrier

Please open an issue in
[RepoTown Issues](https://github.com/githubnext/repotown/issues). Include the
page or game mode, browser and operating system, assistive technology (if
relevant), steps to reproduce, and what you expected versus what happened.
Please keep reports minimal and anonymized; do not include private repository
content or personal information.

## Contributor expectations

When changing the interface, preserve keyboard access and visible focus,
provide accessible names and semantics for controls, respect reduced-motion
preferences, and do not rely on color alone to communicate information. Check
contrast against the rendered background and consider both light and dark
themes. We use [WCAG 2.2](https://www.w3.org/TR/WCAG22/) as a reference.

RepoTown maintainers review accessibility reports and update this page as
support and known limitations change.
