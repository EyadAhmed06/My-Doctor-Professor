import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('timing', Path(__file__).with_name('ci-timing.py'))
timing = importlib.util.module_from_spec(spec)
spec.loader.exec_module(timing)


class TimingTests(unittest.TestCase):
    def test_sum_occupancy_instead_of_confusing_parallel_jobs_with_elapsed_time(self):
        jobs = [dict(name=name, started_at='2026-12-06T12:00:00Z',
                     completed_at='2026-12-06T12:02:00Z', conclusion='success') for name in ('one', 'two')]
        self.assertIn('**4.00 runner-minutes**', timing.summary(jobs))

    def test_unfinished_and_skipped_jobs_do_not_inflate_total(self):
        jobs = [dict(name='running', started_at='2026-12-06T12:00:00Z', completed_at=None),
                dict(name='skip', started_at='2026-12-06T12:00:00Z',
                     completed_at='2026-12-06T12:02:00Z', conclusion='skipped')]
        self.assertIn('**0.00 runner-minutes**', timing.summary(jobs))


if __name__ == '__main__':
    unittest.main()
