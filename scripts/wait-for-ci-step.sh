#!/usr/bin/env bash
# Waits until a step of another job in the same workflow run has succeeded. Fails when that job
# ends without it. Needs the `actions: read` permission and GH_TOKEN.
#
#   scripts/wait-for-ci-step.sh "images (web)" "Build and push"
set -euo pipefail

job=$1
step=$2

while true; do
    # of the last attempt, so that running only the failed jobs again works too. A failed request is retried.
    status=$(JOB=$job STEP=$step gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/jobs?per_page=100" --jq '
        .jobs[] | select(.name == env.JOB)
        | (.steps[]? | select(.name == env.STEP) | .conclusion // empty) // .conclusion // "waiting"') || status=waiting

    case $status in
        success) exit 0 ;;
        waiting | "") sleep 2 ;;
        *)
            echo "::error::$step: $status in the job $job"
            exit 1
            ;;
    esac
done
