"""Verify exact-commit CI dependencies without holding a runner in a polling loop."""
import json
import os
import re
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BRANCH = "agent/phase1-interactions"
CI_PATH = ".github/workflows/ci.yml"
REQUIRED_CHECK = "CI required checks"


def api(path):
    request = Request(
        f"https://api.github.com/repos/{os.environ['GH_REPO']}{path}",
        headers={
            "Authorization": f"Bearer {os.environ['GH_TOKEN']}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def verify_run(run, sha, automatic):
    if (run.get("path") != CI_PATH or run.get("head_sha") != sha
            or run.get("head_branch") != BRANCH or run.get("event") != "push"):
        raise RuntimeError("Release requires the exact production SHA from the CI push workflow")
    # When called through `needs: required`, this same run is still in progress
    # because deployment is its final job. A finished run whose deployment failed
    # can be retried manually, provided its verification aggregate still passed.
    if not automatic and (run["status"] != "completed" or run["conclusion"] not in {"success", "failure"}):
        raise RuntimeError("Manual release requires the latest CI run to have finished verification")
    if automatic and run["status"] not in {"in_progress", "completed"}:
        raise RuntimeError("Calling CI run is not active or completed")
    if automatic and run["status"] == "completed" and run["conclusion"] != "success":
        raise RuntimeError("Calling CI run did not succeed")

    jobs = []
    page = 1
    while True:
        result = api(f"/actions/runs/{run['id']}/jobs?filter=latest&per_page=100&page={page}")
        jobs.extend(result["jobs"])
        if len(jobs) >= result["total_count"]:
            break
        if not result["jobs"]:
            raise RuntimeError("Incomplete CI job listing")
        page += 1
    checks = [job for job in jobs if job["name"] == REQUIRED_CHECK]
    if len(checks) != 1 or checks[0]["status"] != "completed" or checks[0]["conclusion"] != "success":
        raise RuntimeError(f"{REQUIRED_CHECK} must have completed successfully")


def main():
    automatic = os.environ["GITHUB_EVENT_NAME"] == "push"
    head = api(f"/branches/{BRANCH}")["commit"]["sha"]
    sha = os.environ["GITHUB_SHA"] if automatic else head
    requested = os.environ.get("REQUESTED_SHA", "").strip()
    if requested and (not re.fullmatch("[a-fA-F0-9]{40}", requested) or requested.lower() != sha):
        raise RuntimeError("Requested release must match the current production branch HEAD")

    if head != sha:
        print("Skipping release superseded by a newer commit", flush=True)
        return

    if automatic:
        pulls = api(f"/commits/{sha}/pulls?per_page=100")
        if not any(pull.get("merged_at") and pull["base"]["ref"] == BRANCH
                   and pull["merge_commit_sha"] == sha for pull in pulls):
            print("Skipping branch update without a merged pull request", flush=True)
            return

        # Only the canonical CI caller is allowed to use the still-running path.
        expected = f"{os.environ['GH_REPO']}/{CI_PATH}@refs/heads/{BRANCH}"
        if os.environ.get("GITHUB_WORKFLOW_REF") != expected:
            raise RuntimeError("Automatic release must be called by the production CI workflow")
        run = api(f"/actions/runs/{os.environ['GITHUB_RUN_ID']}")
    else:
        query = urlencode({"head_sha": sha, "event": "push", "branch": BRANCH, "per_page": 100})
        runs = api(f"/actions/workflows/ci.yml/runs?{query}")["workflow_runs"]
        if not runs:
            raise RuntimeError("No CI push run exists for the current production SHA")
        run = max(runs, key=lambda item: (item["id"], item.get("run_attempt", 1)))

    verify_run(run, sha, automatic)
    # Check again immediately before handing the pinned SHA to the release job.
    if api(f"/branches/{BRANCH}")["commit"]["sha"] != sha:
        if automatic:
            print("Skipping release superseded during verification", flush=True)
            return
        raise RuntimeError("Production branch changed. Start a release for its new HEAD")
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        output.write(f"sha={sha}\n")
    print(f"Approved release {sha}", flush=True)


if __name__ == "__main__":
    main()
