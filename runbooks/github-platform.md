# GitHub Platform Runbook

## Scope

This runbook supports a demonstration using GitHub's public Statuspage feed and the public `github/docs` repository. It is not an authoritative operational runbook for GitHub's internal systems.

## Initial investigation

1. Read the `github-platform` service health and record the Statuspage indicator.
2. Review affected components and unresolved incidents reported by GitHub Status.
3. Call `build_incident_brief` to collect Statuspage, GitHub repository, and GitHub Actions evidence in one time-bounded response.
4. Review `sourceStatus` and `dataCompleteness` to identify unavailable or partial providers.
5. Inspect workflow run status, conclusion, branch, commit SHA, and evidence IDs. Use `get_recent_workflow_runs` for a focused workflow-only query when deeper inspection is needed.
6. Compare provider timestamps within the incident time window.
7. Record unavailable sources and missing evidence explicitly.

## Interpretation boundaries

- GitHub Status is the source for the public service-status signals in this demo.
- The `github/docs` repository is an illustrative activity source, not a deployment feed for GitHub's production platform.
- A commit or release in that repository does not establish that a production change was deployed.
- The unified incident brief includes workflow executions as first-class evidence and links them to a `workflow_run` signal.
- A successful workflow run confirms only the reported workflow execution result; it is not proof of deployment.
- A failed workflow run does not by itself prove a production service is affected.
- Temporal proximity between repository activity and a status incident does not establish causation.
- This demo cannot access internal telemetry, deployment records, paging systems, or private incident channels.

## Follow-up checks

For a real organization, replace this demo entry with the service's own public or approved Statuspage source, its actual source repository, and an operator-maintained runbook that documents internal dashboards, owners, escalation paths, and recovery procedures.
