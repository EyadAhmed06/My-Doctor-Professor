import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('plan', Path(__file__).with_name('ci-plan.py'))
planner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(planner)


class PlanTests(unittest.TestCase):
    def test_release_and_scheduled_runs_cannot_filter_coverage(self):
        for event in ('push', 'schedule', 'workflow_dispatch'):
            result = planner.plan(event, ['docs/example.md'])
            self.assertTrue(result['full'])
            self.assertTrue(all(result[key] for key in ('frontend', 'backend', 'database', 'pdf', 'codeql')))
            self.assertEqual(result['browser_specs'], [])

    def test_missing_diff_and_ci_changes_select_everything(self):
        for paths in (None, ['.github/workflows/ci.yml'], ['deploy/update-ec2.sh'], ['shared/types.ts']):
            self.assertTrue(planner.plan('pull_request', paths)['full'])

    def test_docs_do_not_request_application_jobs(self):
        result = planner.plan('pull_request', ['docs/example.md', 'README.md'])
        self.assertEqual(result['workspaces'], [])
        self.assertFalse(result['frontend'] or result['backend'] or result['codeql'])

    def test_home_auth_selection_still_covers_cross_page_contracts(self):
        result = planner.plan('pull_request', ['frontend/src/components/login-page.tsx'])
        self.assertEqual(result['workspaces'], ['frontend'])
        self.assertIn('platform-completion.spec.ts', result['browser_specs'])
        self.assertFalse(result['database'] or result['pdf'])

    def test_shared_ui_and_unknown_frontend_files_run_all_specs(self):
        for path in ('frontend/src/components/ux-provider.tsx', 'frontend/src/app/globals.css',
                     'frontend/package-lock.json', 'frontend/src/components/new-page.tsx'):
            result = planner.plan('pull_request', [path])
            self.assertTrue(result['frontend'])
            self.assertEqual(result['browser_specs'], [])

    def test_backend_changes_keep_database_and_pdf_contracts(self):
        result = planner.plan('pull_request', ['backend/src/modules/auth/auth.service.ts'])
        self.assertTrue(result['backend'] and result['database'] and result['pdf'])
        self.assertFalse(result['frontend'])

    def test_mixed_changes_select_union(self):
        result = planner.plan('pull_request', ['frontend/src/app/login/page.tsx', 'backend/package-lock.json'])
        self.assertEqual(result['workspaces'], ['frontend', 'backend'])
        self.assertTrue(result['dependencies'] and result['pdf'])


if __name__ == '__main__':
    unittest.main()
