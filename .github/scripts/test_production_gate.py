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


def runs():
    return [dict(id=index, name=name, head_sha=SHA, event="push",
                 head_branch=gate.BRANCH, status="completed", conclusion="success")
            for index, name in enumerate(gate.CHECKS)]


class ProductionGateTests(unittest.TestCase):
    def test_requires_all_checks_on_exact_commit_and_branch(self):
        self.assertEqual(gate.check_state(runs(), SHA), [])
        data = runs()
        data[0]["head_sha"] = "b" * 40
        data[1]["head_branch"] = "main"
        self.assertEqual(gate.check_state(data, SHA), list(gate.CHECKS[:2]))

    def test_latest_failure_overrides_older_success(self):
        data = runs()
        data.append(dict(data[0], id=100, conclusion="failure"))
        with self.assertRaisesRegex(RuntimeError, "Security finished with failure"):
            gate.check_state(data, SHA)

    def test_in_progress_rerun_waits(self):
        data = runs()
        data[0].update(status="in_progress", conclusion=None)
        self.assertEqual(gate.check_state(data, SHA), ["Security"])

    def execute_gate(self, responses, event="push"):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "output"
            output.touch()
            environment = {"GITHUB_EVENT_NAME": event, "GITHUB_SHA": SHA,
                           "GITHUB_OUTPUT": str(output), "REQUESTED_SHA": ""}
            with patch.dict(os.environ, environment), patch.object(gate, "api", side_effect=responses), patch.object(gate.time, "sleep"):
                gate.main()
            return output.read_text()

    def test_merged_commit_is_released_only_after_pending_checks_finish(self):
        head = {"commit": {"sha": SHA}}
        merged = [{"merged_at": "2026-11-30", "base": {"ref": gate.BRANCH}, "merge_commit_sha": SHA}]
        output = self.execute_gate([head, merged, head, {"workflow_runs": []},
                                    head, {"workflow_runs": runs()}])
        self.assertEqual(output, f"sha={SHA}\n")

    def test_direct_push_does_not_deploy(self):
        self.assertEqual(self.execute_gate([{"commit": {"sha": SHA}}, []]), "")

    def test_superseded_merge_does_not_deploy(self):
        merged = [{"merged_at": "2026-11-30", "base": {"ref": gate.BRANCH}, "merge_commit_sha": SHA}]
        self.assertEqual(self.execute_gate([
            {"commit": {"sha": SHA}}, merged, {"commit": {"sha": "b" * 40}},
        ]), "")

    def test_manual_deployment_uses_current_head(self):
        head = {"commit": {"sha": SHA}}
        self.assertEqual(self.execute_gate([head, head, {"workflow_runs": runs()}],
                                          event="workflow_dispatch"), f"sha={SHA}\n")


if __name__ == "__main__":
    unittest.main()
