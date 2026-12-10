# Repository workflow

Follow `AGENTS.md` for recipe content, design, media, and validation. Use the
`create-recipe` skill for importing recipes from URLs.

## Complete every task

1. Implement the requested change and run the relevant checks. Preserve unrelated
   work and do not treat incomplete or failed work as completed.
2. Before finishing, consider whether the task established any durable,
   actionable repository learning. If so, persist it in the appropriate existing
   file: `AGENTS.md` for shared conventions, the skill for URL-to-recipe workflow,
   or `README.md` for user-facing usage. Update the bundled HTML template and its
   identical `docs` copy together when the learning affects the template.
3. Keep learning updates concise and verified. Do not record secrets, personal
   information, temporary task status, speculative conclusions, or duplicate
   guidance. If there are no new learnings, do not manufacture a documentation
   change or create a separate learning log.
4. Review the diff for accidental changes and sensitive data. Commit the task's
   changes, including any learning updates, with a descriptive message. Include
   `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>` unless
   the user explicitly requests otherwise. Stage only task-related files unless
   the user explicitly asks to include all pending changes.
5. Push the commit to the current branch's configured upstream before reporting
   completion. For a new branch, set its upstream on `origin`; do not force-push,
   rewrite history, or change branches to bypass a rejection.
6. Confirm the remote branch contains the new commit. If the task changes the
   published site on `main`, also verify the Pages deployment and affected URLs.
   If pushing or deployment is blocked, report the actual state and blocker
   instead of claiming publication.

Do not create empty commits or push when there are no changes. An explicit user
request to pause, skip committing, or skip pushing overrides this default.
