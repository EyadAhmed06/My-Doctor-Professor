"""Publish actual job/step durations in the existing CI summary job."""
import json
import os
from datetime import datetime
from urllib.request import Request, urlopen


def seconds(start, end):
    if not start or not end:
        return 0
    return max(0, (datetime.fromisoformat(end.replace('Z', '+00:00'))
                   - datetime.fromisoformat(start.replace('Z', '+00:00'))).total_seconds())


def summary(jobs):
    completed = [job for job in jobs if job.get('completed_at') and job.get('started_at')
                 and job.get('conclusion') != 'skipped']
    lines = ['## Verification timing', '',
             'Measured job occupancy, not billing data. Deployment follows this summary.', '',
             '| Job | Result | Duration |', '|---|---|---:|']
    for job in sorted(completed, key=lambda job: seconds(job['started_at'], job['completed_at']), reverse=True):
        duration = seconds(job['started_at'], job['completed_at'])
        lines.append(f"| {job['name'].replace('|', '/')} | {job.get('conclusion')} | {duration / 60:.2f} min |")
    total = sum(seconds(job['started_at'], job['completed_at']) for job in completed)
    lines.extend(['', f'Total verification job occupancy: **{total / 60:.2f} runner-minutes**.', '',
                  '### Slowest steps', '', '| Step | Duration |', '|---|---:|'])
    steps = [(job['name'], step) for job in completed for step in job.get('steps', [])
             if step.get('completed_at') and step.get('started_at')]
    for name, step in sorted(steps, key=lambda pair: seconds(pair[1]['started_at'], pair[1]['completed_at']), reverse=True)[:10]:
        label = f"{name} / {step['name']}".replace('|', '/')
        duration = seconds(step['started_at'], step['completed_at'])
        lines.append(f'| {label} | {duration:.0f} sec |')
    return '\n'.join(lines) + '\n'


def main():
    jobs = []
    page = 1
    while True:
        url = (f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/actions/runs/"
               f"{os.environ['GITHUB_RUN_ID']}/jobs?filter=latest&per_page=100&page={page}")
        request = Request(url, headers={'Authorization': f"Bearer {os.environ['GH_TOKEN']}",
                                        'Accept': 'application/vnd.github+json'})
        with urlopen(request, timeout=30) as response:
            result = json.load(response)
        jobs.extend(result['jobs'])
        if len(jobs) >= result['total_count']:
            break
        if not result['jobs']:
            raise RuntimeError('Incomplete job timing response')
        page += 1
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as output:
        output.write(summary(jobs))


if __name__ == '__main__':
    main()
