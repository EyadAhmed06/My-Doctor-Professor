"""Fail closed when a selected prerequisite is skipped, cancelled, or fails."""
import json
import os


def validate(jobs):
    scope = jobs['plan']['outputs']
    expected = {'plan': True, 'security': True,
                'browser': scope.get('frontend') == 'true',
                'database': scope.get('database') == 'true',
                'pdf': scope.get('pdf') == 'true'}
    blocked = {name: jobs.get(name, {}).get('result', 'missing')
               for name, selected in expected.items()
               if jobs.get(name, {}).get('result') != ('success' if selected else 'skipped')}
    if blocked:
        raise RuntimeError(f'CI blocked: {blocked}')


if __name__ == '__main__':
    validate(json.loads(os.environ['JOBS']))
    print('All selected checks passed.')
