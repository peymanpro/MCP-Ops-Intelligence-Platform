# GitHub Platform Runbook

## Scope

This runbook supports a demonstration using GitHub's public Statuspage feed and the public `github/docs` repository. It is not an authoritative operational runbook for GitHub's internal systems.

## Initial investigation

1. Read the `github-platform` service health and record the Statuspage indicator.
2. Review affected components and unresolved incidents reported by GitHub Status.
3. Check recent releases and commits in the configured public repository.
4. Review recent GitHub Actions workflow runs, including their event, branch, status, and conclusion.
5. Compare provider timestamps within the incident time window.
6. Record unavailable sources and missing evidence explicitly.

## Interpretation boundaries

- GitHub Status is the source for the public service-status signals in this demo.
- The `github/docs` repository is an illustrative activity source, not a deployment feed for GitHub's production platform.
- A commit or release in that repository does not establish that a production change was deployed.
- A successful workflow run confirms only the reported workflow execution result; it is not proof of deployment.
- A failed workflow run does not by itself prove a production service is affected.
- Temporal proximity between repository activity and a status incident does not establish causation.
- This demo cannot access internal telemetry, deployment records, paging systems, or private incident channels.

## Follow-up checks

For a real organization, replace this demo entry with the service's own public or approved Statuspage source, its actual source repository, and an operator-maintained runbook that documents internal dashboards, owners, escalation paths, and recovery procedures.
