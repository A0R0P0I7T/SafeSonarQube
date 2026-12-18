# Safe SonarQube Night Shift

An approval-first overnight worker for reducing a small, allowlisted set of SonarQube findings. It scans open issues, asks Tirion to investigate one issue at a time, preserves a local audit trail, and leaves proposed changes for a person to review. It never merges code or changes the quality gate.

## Status

This is the initial MVP scaffold. SonarQube issue retrieval, rule allowlisting, Tirion invocation, local checkpoints and JSONL run logs are implemented. **The Omega durable workflow integration, isolated worktree per fix, automated test/Sonar verification, and pull-the-plug demo are not complete yet.** Do not treat this version as hackathon submission-ready. The current local JSON checkpoint is a development fallback, not a substitute for Omega's durable workflow runner.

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

See [.env.example](.env.example). Begin with a narrow list of known, low-risk rule keys. `MAX_ISSUES_PER_RUN` defaults to five. Prefer a dedicated public sample repository and least-privilege Sonar token.

## Planned event-complete workflow

1. Omega scan/triage agents fetch SonarQube issues and classify only allowlisted findings.
2. An Omega handoff invokes Tirion in a disposable worktree for exactly one finding.
3. A verifier runs the target repo's tests and checks the SonarQube quality gate; failures are discarded and logged.
4. A durable Omega checkpoint stores each completed step; the worker resumes after process termination without repeating finished work.
5. Only verified diffs become review-ready proposals. A morning digest includes successes, failures, skipped issues and links/evidence.

The project needs this integration before claiming it uses Omega or qualifies for the Night Shift challenge. The challenge also requires a genuine six-hour unattended run, public licensed repository, SonarQube quality gate on main, and a <=3 minute demo showing Tirion, Omega and a real stop/restart test.

## License

MIT. See [LICENSE](LICENSE).
