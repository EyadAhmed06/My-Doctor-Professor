import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("gate", Path(__file__).with_name("production-gate.py"))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)
SHA = "a" * 40
HEAD = {"commit": {"sha": SHA}}
MERGED = [{"merged_at": "2026-12-06", "base": {"ref": gate.BRANCH}, "merge_commit_sha": SHA}]


def run(**overrides):
    return dict(id=42, path=gate.CI_PATH, head_sha=SHA, event="push", head_branch=gate.BRANCH,
                status="in_progress", conclusion=None) | overrides


def jobs(**overrides):
    return {"total_count": 1, "jobs": [dict(name=gate.REQUIRED_CHECK, status="completed",
                                           conclusion="success") | overrides]}


class ProductionGateTests(unittest.TestCase):
    def execute_gate(self, responses, event="push", **env):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "output"
            output.touch()
            environment = {"GITHUB_EVENT_NAME": event, "GITHUB_SHA": SHA,
                           "GITHUB_OUTPUT": str(output), "REQUESTED_SHA": "", "GITHUB_RUN_ID": "42",
                           "GH_REPO": "owner/repo",
                           "GITHUB_WORKFLOW_REF": f"owner/repo/{gate.CI_PATH}@refs/heads/{gate.BRANCH}"} | env
            with patch.dict(os.environ, environment), patch.object(gate, "api", side_effect=responses) as api:
                gate.main()
            return output.read_text(), api.call_args_list

    def test_merged_commit_uses_completed_dependencies_without_polling(self):
        output, calls = self.execute_gate([HEAD, MERGED, run(), jobs(), HEAD])
        self.assertEqual(output, f"sha={SHA}\n")
        self.assertEqual(len(calls), 5)
        self.assertIn('/actions/runs/42', str(calls[2]))

    def test_direct_push_does_not_deploy(self):
        self.assertEqual(self.execute_gate([HEAD, []])[0], "")

    def test_superseded_merge_does_not_query_ci_or_deploy(self):
        self.assertEqual(self.execute_gate([{"commit": {"sha": "b" * 40}}])[0], "")

    def test_branch_moving_during_verification_does_not_deploy(self):
        output, _ = self.execute_gate([HEAD, MERGED, run(), jobs(), {"commit": {"sha": "b" * 40}}])
        self.assertEqual(output, "")

    def test_untrusted_automatic_caller_is_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'production CI workflow'):
            self.execute_gate([HEAD, MERGED], GITHUB_WORKFLOW_REF="owner/repo/.github/workflows/other.yml@refs/heads/main")

    def test_wrong_commit_branch_event_and_workflow_are_rejected(self):
        for override in ({"head_sha": "b" * 40}, {"head_branch": "main"},
                         {"event": "pull_request"}, {"path": ".github/workflows/security.yml"}):
            with self.subTest(override=override), self.assertRaisesRegex(RuntimeError, 'exact production SHA'):
                gate.verify_run(run(**override), SHA, automatic=True)

    def test_failed_cancelled_skipped_and_pending_checks_block_release(self):
        for status, conclusion in (("completed", "failure"), ("completed", "cancelled"),
                                   ("completed", "skipped"), ("in_progress", None)):
            with self.subTest(conclusion=conclusion), patch.object(gate, 'api', return_value=jobs(status=status, conclusion=conclusion)):
                with self.assertRaisesRegex(RuntimeError, 'must have completed successfully'):
                    gate.verify_run(run(), SHA, automatic=True)

    def test_missing_or_duplicate_aggregate_blocks_release(self):
        for data in ({"jobs": [], "total_count": 0}, {"jobs": jobs()['jobs'] * 2, "total_count": 2}):
            with patch.object(gate, 'api', return_value=data), self.assertRaises(RuntimeError):
                gate.verify_run(run(), SHA, automatic=True)

    def test_job_pagination_cannot_hide_the_required_check(self):
        with patch.object(gate, 'api', side_effect=[{"total_count": 2, "jobs": [{"name": "other"}]},
                                                   {"total_count": 2, "jobs": jobs()['jobs']}]):
            gate.verify_run(run(), SHA, automatic=True)

    def test_manual_release_requires_latest_success_on_current_head(self):
        good = run(status="completed", conclusion="success")
        output, _ = self.execute_gate([HEAD, {"workflow_runs": [good]}, jobs(), HEAD], event="workflow_dispatch")
        self.assertEqual(output, f"sha={SHA}\n")

    def test_manual_release_does_not_fall_back_to_an_older_success(self):
        good = run(status="completed", conclusion="success")
        bad = run(id=43, status="completed", conclusion="failure")
        with self.assertRaisesRegex(RuntimeError, 'must have completed successfully'):
            self.execute_gate([HEAD, {"workflow_runs": [good, bad]}, jobs(conclusion='failure')], event="workflow_dispatch")

    def test_manual_retry_of_failed_deployment_reuses_successful_verification(self):
        failed_deploy = run(status='completed', conclusion='failure')
        output, _ = self.execute_gate([HEAD, {'workflow_runs': [failed_deploy]}, jobs(), HEAD], event='workflow_dispatch')
        self.assertEqual(output, f'sha={SHA}\n')

    def test_manual_release_without_ci_and_wrong_requested_sha_are_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'No CI push run'):
            self.execute_gate([HEAD, {"workflow_runs": []}], event="workflow_dispatch")
        for requested in ('main', 'b' * 40):
            with self.assertRaisesRegex(RuntimeError, 'current production branch HEAD'):
                self.execute_gate([HEAD], event="workflow_dispatch", REQUESTED_SHA=requested)

    def test_cancelled_and_failed_calling_runs_block_release(self):
        for status, conclusion in (("completed", "cancelled"), ("completed", "failure"), ("queued", None)):
            with self.subTest(conclusion=conclusion), self.assertRaises(RuntimeError):
                gate.verify_run(run(status=status, conclusion=conclusion), SHA, automatic=True)


if __name__ == "__main__":
    unittest.main()
