### Ducky gets one retry before submission {#dev-coding}

#### Notes

illustrative

#### Summary

Step through Ducky’s local coding task. An automated test fails, so Ducky debugs, edits and rebuilds before checking the change again and submitting it.

#### Keywords

Ducky, developer, coding, state machine, localChecks, edit, build, test, use, debug, retry, submission, CI

#### Captions

- Ducky took issue number one. What happens before we see a pull request?
- Start coding. Ducky edits the files, builds them and runs automated tests.
- One test failed. Can Ducky just run it again?
- First comes debugging, then an edit and a fresh build. There’s only one retry for the whole task.
- The tests passed this time. What does Use mean?
- Ducky tries the change manually, then submits it. CI, review and merge are separate.

#### Reading

[
  {"type":"text","text":"Ducky keeps the same claim on issue #1 throughout the local task. Start coding advances through preparation and travel to Edit. Next action stops at each change of phase."},
  {"type":"table","caption":"Ducky’s local checkout in sample/playbooks","columns":["Pass","Actions","Result"],"rows":[
    ["First attempt","Edit → Build → Test","An automated test fails on ui:b."],
    ["Only retry","Debug → Edit → Build → Test → Use","Ducky fixes the failed check, rebuilds, runs the tests and tries the change manually."],
    ["Submission","Publish the branch files","Local work ends. CI, review and merge are outside this task."]
  ]},
  {"type":"text","text":"The developer’s localChecks preference selects test for automated tests, use for manual testing or both for automated tests followed by manual use. All three start with a build. A second failure submits the current files without running any remaining checks."}
]

#### Evidence

verified: ce31d7e5dce86894c752035bf98516d4b589e6fd 2026-12-13
code: src/engine/playbooks/coding.js
code: test/playbooks.test.mjs
docs: spec/CityCoding.md

#### Rank

total: 81.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 805f3484b688
rubric: 1
ranked: 2026-12-18
why: The printed explanation reveals the player-driven retry before failure.
fix: Reveal the Test-to-Edit arrow and single retry limit when the test fails. Title: When a test fails, Ducky edits before retrying.

