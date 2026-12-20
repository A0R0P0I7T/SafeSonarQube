# Safe SonarQube Night Shift

An approval-first overnight worker for reducing a small, allowlisted set of SonarQube findings. It scans open issues, asks Tirion to investigate one issue at a time, preserves a local audit trail, and leaves proposed changes for a person to review. It never merges code or changes the quality gate.

## Status

The worker now uses Omega's `AgentWorkflowRunner` for a durable cycle checkpoint, processes eligible findings in isolated Git worktrees, invokes Tirion, runs the configured local verification command and SonarScanner, waits for the SonarQube quality gate, and saves passing diffs under `proposals/`. Work-item state and timestamped logs survive restarts. No change is merged or pushed automatically.

This is still not a submission-complete hackathon entry: the Omega graph currently invokes a deterministic cycle tool rather than a multi-agent crew with specialist handoffs, and a genuine six-hour unattended run, SonarQube gate pass on main, and pull-the-plug demo have not been performed. The chat subscription configured for Omega is not consumed by this deterministic graph; Tirion uses its own configured model subscription.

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

1. Omega scan/triage agents fetch SonarQube issues and classify only allowlisted findings.
2. An Omega handoff invokes Tirion in a disposable worktree for exactly one finding.
3. A verifier runs the target repo's tests and checks the SonarQube quality gate; failures are discarded and logged.
4. A durable Omega checkpoint stores each completed step; the worker resumes after process termination without repeating finished work.
5. Only verified diffs become review-ready proposals. A morning digest includes successes, failures, skipped issues and links/evidence.

The project needs this integration before claiming it uses Omega or qualifies for the Night Shift challenge. The challenge also requires a genuine six-hour unattended run, public licensed repository, SonarQube quality gate on main, and a <=3 minute demo showing Tirion, Omega and a real stop/restart test.

## License

MIT. See [LICENSE](LICENSE).
