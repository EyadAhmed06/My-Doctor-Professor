import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('required', Path(__file__).with_name('ci-required.py'))
required = importlib.util.module_from_spec(spec)
spec.loader.exec_module(required)


def jobs(frontend='true', backend='true'):
    return {'plan': {'result': 'success', 'outputs': {'frontend': frontend, 'database': backend, 'pdf': backend}},
            'security': {'result': 'success'},
            'browser': {'result': 'success' if frontend == 'true' else 'skipped'},
            'database': {'result': 'success' if backend == 'true' else 'skipped'},
            'pdf': {'result': 'success' if backend == 'true' else 'skipped'}}


class RequiredTests(unittest.TestCase):
    def test_selected_success_and_intentionally_skipped_jobs_pass(self):
        for frontend, backend in (('true', 'true'), ('false', 'false'), ('true', 'false'), ('false', 'true')):
            required.validate(jobs(frontend, backend))

    def test_selected_failure_skip_cancellation_and_missing_job_block(self):
        for name in jobs():
            for result in ('failure', 'cancelled', 'skipped'):
                data = jobs()
                data[name]['result'] = result
                with self.subTest(name=name, result=result), self.assertRaises(RuntimeError):
                    required.validate(data)
        data = jobs()
        del data['browser']
        with self.assertRaises(RuntimeError):
            required.validate(data)

    def test_failed_planner_cannot_pass_as_docs_only(self):
        data = jobs('false', 'false')
        data['plan'] = {'result': 'failure', 'outputs': {}}
        with self.assertRaises(RuntimeError):
            required.validate(data)


if __name__ == '__main__':
    unittest.main()
