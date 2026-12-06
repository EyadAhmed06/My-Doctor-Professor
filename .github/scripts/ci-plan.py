"""Conservative PR selection; every release gets the complete verification plan."""
import json
import os
from pathlib import Path
import subprocess

AUTH_FILES = {
    "frontend/src/components/landing-page.tsx",
    "frontend/src/components/login-page.tsx",
    "frontend/src/components/register-page.tsx",
    "frontend/src/components/account-action-page.tsx",
    "frontend/src/components/auth-journey-context.tsx",
    "frontend/src/components/public-flow-refinement.css",
    "frontend/tests/browser/session-theme.regression.spec.ts",
}
AUTH_ROUTES = {"page.tsx", "login/page.tsx", "register/page.tsx",
               "forgot-password/page.tsx", "reset-password/page.tsx", "verify-email/page.tsx"}
AUTH_SPECS = ["session-theme.regression.spec.ts", "theme-layout.audit.spec.ts",
              "platform-completion.spec.ts", "workspace.smoke.spec.ts"]


def plan(event, paths=None):
    # Missing diff, CI changes and unclassified root files fail open to full coverage.
    full = event != "pull_request" or paths is None or any(
        not p.startswith(("frontend/", "backend/", "docs/"))
        and p not in {"README.md", "LICENSE", ".gitignore", ".editorconfig"}
        for p in paths
    )
    paths = paths or []
    frontend_paths = [p for p in paths if p.startswith("frontend/")]
    frontend = full or bool(frontend_paths)
    backend = full or any(p.startswith("backend/") for p in paths)
    auth_only = bool(frontend_paths) and all(
        p in AUTH_FILES or (p.startswith("frontend/src/app/")
                            and p.removeprefix("frontend/src/app/") in AUTH_ROUTES)
        for p in frontend_paths
    )
    return {
        "full": full,
        "frontend": frontend,
        "backend": backend,
        "database": backend,
        "pdf": backend,
        "codeql": frontend or backend,
        "dependencies": full or any(p.endswith(("package.json", "package-lock.json")) for p in paths),
        "workspaces": [name for name, enabled in (("frontend", frontend), ("backend", backend)) if enabled],
        "browser_specs": AUTH_SPECS if not full and auth_only else [],
    }


def main():
    event = os.environ["GITHUB_EVENT_NAME"]
    paths = None
    if event == "pull_request":
        payload = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
        base = payload["pull_request"]["base"]["sha"]
        try:
            subprocess.run(["git", "fetch", "--no-tags", "--depth=1", "origin", base], check=True)
            paths = subprocess.check_output(
                ["git", "diff", "--name-only", "--no-renames", "-z", base, "HEAD"]
            ).decode().rstrip("\0").split("\0")
            paths = [p for p in paths if p]
        except (subprocess.SubprocessError, UnicodeError):
            print("::warning::Cannot establish the PR diff; running complete verification.")
    result = plan(event, paths)
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        for key, value in result.items():
            output.write(f"{key}={json.dumps(value, separators=(',', ':'))}\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
