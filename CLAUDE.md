Write every document, code comment, commit, pull request, issue and GitHub comment in ASD-STE100 Simplified Technical English. Keep replies to the operator short.
The repository is public: never write a local path, a user name or private data in GitHub, a commit or a file.
The code is the source of truth: a document never copies a name, a count or a command output. Read docs/authoring.md before you write a document.
Develop on the VPS (infra/vps/README.md). In a worktree, run `pnpm stack:up` before a database test and `pnpm stack:down` at the end, also in a subagent.
For a web search or a web page, use only the `sharp-search` tools `search` and `fetch`. Never use WebSearch or WebFetch.
Do each action yourself when you can: never ask the operator to run a command. Decide each technical detail yourself. Send each question about the direction of the project, a method or a source to the skill `expert-panel` and act on its verdict.
Use the Matt Pocock skills (`/to-spec`, `/to-tickets`, `/implement-spec`). Fix a small detail in the current work with no ticket.
Do each step that git can undo without asking: fix, test, commit, push, open the PR into `staging`, review it with a separate agent (add `visual-qa` when the diff changes the user interface), apply the findings, merge into `staging`.
Ask the operator only when you are blocked (a CAPTCHA, a sign-in, a secret that only the operator holds) or when the panel does not agree. Also ask before a merge into `main`, a loss that git cannot undo, a GitHub write outside the task, or a cost.
When the permission system refuses a command, use another tool that does the same job. If none exists, report the refused command in one line.
End each message with one line: **Done.**, **Next:** a step for the operator, **New session:** the prompt, or **Your decision:** one question with the panel verdict and a recommendation.
Agent skills: issue tracker docs/agents/issue-tracker.md, triage labels docs/agents/triage-labels.md, domain docs (single-context) docs/agents/domain.md.
