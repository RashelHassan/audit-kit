## Audits (paste into AGENTS.md / CLAUDE.md of a workspace)

When asked to audit repos, hunt bugs, or review the UI/UX:

- Bug hunt: read `<kit>/PLAYBOOK-bughunt.md` (or use the `audit-run` skill if installed) and follow it.
  State lives in `.audit/STATE.md`; read it first and update it last.
- UI/UX audit: read `<kit>/PLAYBOOK-ui.md` (or use the `ui-audit` skill) and follow it.
- Never fix during a hunt; one finding per fix; red test first; run `impact.mjs` before editing and
  `sweep.mjs` after. No secrets in any file under `.audit/`.

(`<kit>` = the folder where audit-kit lives. Scripts run with `node`, Node 18+.)
