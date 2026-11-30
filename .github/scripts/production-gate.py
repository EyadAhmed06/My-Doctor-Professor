"""Resolve the current production release and wait for its exact-commit CI."""
import json
import os
import re
import time
from urllib.request import Request, urlopen

BRANCH = "agent/phase1-interactions"
CHECKS = ("Security", "Browser Regression", "Full-stack Database Contract", "PDF Inspector Contract")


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


def check_state(runs, sha):
    pending = []
    for name in CHECKS:
        matching = [run for run in runs if run["name"] == name
                    and run["head_sha"] == sha and run["event"] == "push"
                    and run["head_branch"] == BRANCH]
        if not matching:
            pending.append(name)
            continue
        latest = max(matching, key=lambda run: (run["id"], run.get("run_attempt", 1)))
        if latest["status"] != "completed":
            pending.append(name)
        elif latest["conclusion"] != "success":
            raise RuntimeError(f"{name} finished with {latest['conclusion']}")
    return pending


def main():
    automatic = os.environ["GITHUB_EVENT_NAME"] == "push"
    head = api(f"/branches/{BRANCH}")["commit"]["sha"]
    sha = os.environ["GITHUB_SHA"] if automatic else head
    requested = os.environ.get("REQUESTED_SHA", "").strip()
    if requested and (not re.fullmatch("[a-fA-F0-9]{40}", requested) or requested.lower() != sha):
        raise RuntimeError("Requested release must match the current production branch HEAD")

    if automatic:
        pulls = api(f"/commits/{sha}/pulls?per_page=100")
        if not any(pull.get("merged_at") and pull["base"]["ref"] == BRANCH
                   and pull["merge_commit_sha"] == sha for pull in pulls):
            print("Skipping branch update without a merged pull request", flush=True)
            return

    deadline = time.monotonic() + 50 * 60
    while True:
        if api(f"/branches/{BRANCH}")["commit"]["sha"] != sha:
            if automatic:
                print("Skipping release superseded by a newer commit", flush=True)
                return
            raise RuntimeError("Production branch changed. Start a release for its new HEAD")
        runs = api(f"/actions/runs?head_sha={sha}&event=push&per_page=100")["workflow_runs"]
        pending = check_state(runs, sha)
        if not pending:
            with open(os.environ["GITHUB_OUTPUT"], "a") as output:
                output.write(f"sha={sha}\n")
            print(f"Approved release {sha}", flush=True)
            return
        if time.monotonic() >= deadline:
            raise RuntimeError(f"Timed out waiting for {', '.join(pending)}")
        print(f"Waiting for {sha}: {', '.join(pending)}", flush=True)
        time.sleep(30)


if __name__ == "__main__":
    main()
