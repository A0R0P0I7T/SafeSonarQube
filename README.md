# Safe SonarQube Night Shift

An approval-first overnight worker for reducing a small, allowlisted set of SonarQube findings. It scans open issues, asks Tirion to investigate one issue at a time, preserves a local audit trail, and leaves proposed changes for a person to review. It never merges code or changes the quality gate.

## Status

The worker uses Omega's `AgentWorkflowRunner` for durable cycle checkpoints. Each eligible finding goes through an Omega CLI triage subagent, Tirion as the implementation agent, and an independent Omega CLI review subagent before local tests and SonarScanner verification. Omega CLI subagents use the configured Tirion provider through `TIRION_BIN`; this supports the existing OAuth subscription without requiring an OpenAI API key. Work runs in isolated Git worktrees, and passing diffs are saved under `proposals/`. No change is merged or pushed automatically.

The original SafeSonarQube Sonar project currently has a passing quality gate and no open issues. A six-hour unattended run completed on Dec 20, 2026 against a separate disposable demo project and fixed one reproducible JavaScript issue; its evidence is in [submission/six-hour-run.md](submission/six-hour-run.md). The demo project was used because this SonarCloud organization does not allow non-main branch analysis.

The six-hour run logged one finding followed by 23 idle cycles. Since then, the new specialist workflow has been verified on the same controlled demo: triage approved the clear fix, Tirion repaired it, review approved it, the test passed, and Sonar closed the issue. See [submission/specialist-cycle.md](submission/specialist-cycle.md). A short demo video and the event feedback form still need to be completed. The chat subscription configured for Omega is used through Tirion-backed Omega CLI subagents rather than a direct Omega model-provider API key.

## Safety model

- Only rule keys listed in `SAFE_RULES` are eligible. Empty allowlist means no findings are sent to Tirion.
- Vulnerabilities, blocker/critical findings, and messages mentioning credentials are excluded.
- Tirion is asked for the smallest fix, prohibited from suppressing rules or modifying gate configuration, and required to report uncertainty.
- Results are marked `needs_review`; this program does not commit, push, open PRs, or merge.
- Configure a disposable repository that you own or are authorized to use. Never point at employer code or secrets.

## Setup

Requirements: Node.js 22.18+, Tirion installed and authenticated, a SonarQube Cloud project/token, and a repository available locally.

```sh
npm install
cp .env.example .env
# Edit .env. Keep the token private; .env is ignored by git.
npm run typecheck
npm run scan
npm start
```

`npm run scan` runs one scan cycle. `npm start` repeats scans at the configured interval. Stop/restart is safe for completed issue records in this MVP's state file, but an in-flight Tirion invocation is not yet protected by Omega's checkpoint/resume machinery.

View the current digest with `npm run report`. Logs are written to `runs/YYYY-MM-DD.jsonl`; state is stored in `data/state.json`. Both are local runtime artifacts and excluded from git.

## Configuration

See [.env.example](.env.example). Begin with a narrow list of known, low-risk rule keys. `MAX_ISSUES_PER_RUN` defaults to five. Prefer a dedicated public sample repository and least-privilege Sonar token. `SONAR_VERIFICATION_MODE=branch` analyzes each proposal on its isolated branch and requires branch-analysis access. Set it to `main` only for a dedicated disposable Sonar project: proposal scans replace that project's main analysis so the project can verify fixes when branch analysis is unavailable.

If tests or Sonar verification fail after Tirion edits a worktree, the worker still saves the diff under `proposals/` for review; the work item remains rejected and is never merged automatically.

## Planned event-complete workflow

1. An Omega triage subagent examines only a rule-allowlisted finding and may skip it.
2. Omega hands one approved finding to Tirion in a disposable worktree.
3. An independent Omega review subagent checks the proposal before tests and SonarQube quality-gate verification.
4. A durable Omega checkpoint stores each completed step; the worker resumes after process termination without repeating finished work.
5. Only verified diffs become review-ready proposals. A morning digest includes successes, failures, skipped issues and links/evidence.

The remaining engineering work is specialist-agent handoffs in Omega and a pull-the-plug stop/restart demonstration. The challenge submission also needs the public repository, SonarQube project link, six-hour run log, demo video, and feedback form.

## License

MIT. See [LICENSE](LICENSE).
