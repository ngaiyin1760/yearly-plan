#!/usr/bin/env python3
"""Privacy guard for the public yearly-plan repository.

Scans the working tree (tracked and untracked files) and git history for
personal data, credential leaks and public-repo sync regressions.

Output contains only file paths and reasons, never matched values.
Exit code is non-zero when any violation is found.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

DEFAULT_ROOT = Path(__file__).resolve().parent.parent

EXCLUDED_DIR_NAMES = {
    '.git', '__pycache__', '.pytest_cache', '.venv', 'venv', 'node_modules', '.idea', '.vscode',
}
BINARY_EXTS = {
    '.png', '.jpg', '.jpeg', '.gif', '.ico', '.webp', '.bmp', '.woff', '.woff2', '.ttf', '.otf',
    '.eot', '.zip', '.gz', '.tgz', '.pdf', '.pyc', '.mp3', '.mp4', '.webm', '.bundle', '.db',
}
FORBIDDEN_FILE_NAMES = {
    'data.json': 'personal data file data.json must not be present in the repo',
    'handover.md': 'HANDOVER.md contains a personal dataset inventory and must not be present',
}
TEXT_SCAN_EXTS = {'.js', '.mjs', '.cjs', '.html', '.htm', '.md', '.txt', '.csv', '.ndjson', '.log', '.yml', '.yaml', '.xml'}
JSON_EXTS = {'.json'}

SECRET_PATTERNS = [
    ('GitHub token pattern', re.compile(r'(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,})')),
    ('private key marker', re.compile(r'-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY-----')),
    ('Bearer token', re.compile(r'Bearer[ \t]+[A-Za-z0-9_\-\.]{20,}')),
]

DATASET_KEYS = ('years', 'followUp', 'articles')
DATASET_MARKER_RE = re.compile(r'"(?:years|followUp|articles|yearlyCategories|followUpGroups|schemaVersion)"\s*:')
NONEMPTY_ARRAY_RE = re.compile(r'"(?:years|followUp|articles)"\s*:\s*\[\s*[^\]\s]')
NONEMPTY_NOTES_RE = re.compile(r'"notes"\s*:\s*"[^"\s][^"]*"')

FETCH_DATA_RE = re.compile(r"""fetch\s*\([^)]{0,400}data\.json""", re.S)
SW_DATA_RE = re.compile(r'data\.json')
FUNCTION_TOKEN_RE = re.compile(r"""(?:\.token\b|\btoken\s*:|\[\s*['"]token['"]\s*\])""")


def is_excluded_dir(name: str) -> bool:
    low = name.lower()
    return low in EXCLUDED_DIR_NAMES or 'backup' in low


def is_binary_bytes(raw: bytes) -> bool:
    return b'\x00' in raw[:4096]


def read_text(path: Path) -> str | None:
    try:
        raw = path.read_bytes()
    except OSError:
        return None
    if is_binary_bytes(raw):
        return None
    try:
        return raw.decode('utf-8')
    except UnicodeDecodeError:
        return raw.decode('utf-8', errors='ignore')


def parse_seed_data(text: str):
    start = text.find('{')
    end = text.rfind('}')
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        return json.loads(text[start:end + 1])
    except (ValueError, TypeError):
        return None


def dataset_is_populated(obj) -> bool:
    if isinstance(obj, list):
        return any(dataset_is_populated(item) for item in obj)
    if not isinstance(obj, dict):
        return False
    for key in DATASET_KEYS:
        val = obj.get(key)
        if isinstance(val, list) and len(val) > 0:
            return True
    goals = obj.get('goals')
    if isinstance(goals, list) and len(goals) > 0:
        return True
    for item_keys in (('followUp', 'articles'), DATASET_KEYS):
        for key in item_keys:
            items = obj.get(key)
            if not isinstance(items, list):
                continue
            for item in items:
                if isinstance(item, dict) and (
                    str(item.get('title') or '').strip() or str(item.get('notes') or '').strip()
                ):
                    return True
    if str(obj.get('notes') or '').strip() and any(k in obj for k in ('title', 'id', 'year', 'category', 'group')):
        return True
    return False


def extract_function_body(text: str, name: str) -> str | None:
    m = re.search(r'function\s+' + re.escape(name) + r'\s*\([^)]*\)\s*\{', text)
    if not m:
        return None
    start = m.end() - 1
    depth = 0
    for idx in range(start, len(text)):
        ch = text[idx]
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return text[start:idx + 1]
    return None


def scan_text_file(rel_path: str, text: str, violations: list[tuple[str, str]]) -> None:
    lower_name = rel_path.rsplit('/', 1)[-1].lower()

    for reason, pattern in SECRET_PATTERNS:
        if pattern.search(text):
            violations.append((rel_path, f'{reason} detected'))

    if lower_name == 'seed-data.js':
        parsed = parse_seed_data(text)
        if parsed is None:
            violations.append((rel_path, 'seed-data.js could not be parsed as a JSON starter dataset'))
        elif dataset_is_populated(parsed):
            violations.append((rel_path, 'seed-data.js contains non-empty personal dataset arrays'))
        return

    if lower_name == 'sw.js' and SW_DATA_RE.search(text):
        violations.append((rel_path, 'sw.js references data.json'))

    if lower_name == 'app.js':
        if FETCH_DATA_RE.search(text):
            violations.append((rel_path, "app.js still fetches './data.json'"))
        body = extract_function_body(text, 'copyPairLink')
        if body is not None and FUNCTION_TOKEN_RE.search(body):
            violations.append((rel_path, 'app.js copyPairLink payload references a token'))

    suffix = Path(lower_name).suffix
    if suffix in JSON_EXTS:
        try:
            parsed_json = json.loads(text)
            if dataset_is_populated(parsed_json):
                violations.append((rel_path, 'JSON file embeds a non-empty personal dataset'))
            return
        except (ValueError, TypeError):
            pass
    if suffix in TEXT_SCAN_EXTS or suffix in JSON_EXTS:
        if NONEMPTY_ARRAY_RE.search(text):
            violations.append((rel_path, 'text file embeds a non-empty personal dataset'))
        elif DATASET_MARKER_RE.search(text) and NONEMPTY_NOTES_RE.search(text):
            violations.append((rel_path, 'text file embeds personal dataset notes'))


def scan_tree(root: Path) -> tuple[list[tuple[str, str]], int]:
    violations: list[tuple[str, str]] = []
    scanned = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(name for name in dirnames if not is_excluded_dir(name))
        for name in sorted(filenames):
            path = Path(dirpath) / name
            if not path.is_file():
                continue
            rel_path = path.relative_to(root).as_posix()
            lower_name = name.lower()
            if lower_name in FORBIDDEN_FILE_NAMES:
                violations.append((rel_path, FORBIDDEN_FILE_NAMES[lower_name]))
                continue
            if path.suffix.lower() in BINARY_EXTS:
                continue
            text = read_text(path)
            if text is None:
                continue
            scanned += 1
            scan_text_file(rel_path, text, violations)
    return violations, scanned


def git_run(root: Path, args: list[str]):
    return subprocess.run(
        ['git', '-C', str(root)] + args,
        capture_output=True,
        text=True,
        errors='ignore',
    )


def scan_history(root: Path) -> tuple[list[tuple[str, str]], str]:
    if not (root / '.git').exists():
        return [], 'no .git directory'
    listing = git_run(root, ['rev-list', '--objects', '--all'])
    if listing.returncode != 0:
        return [('git history', 'unable to enumerate git objects')], 'history scan failed'
    data_blobs = 0
    seed_blobs: dict[str, str] = {}
    for line in listing.stdout.splitlines():
        parts = line.split(' ', 1)
        if len(parts) != 2:
            continue
        sha, obj_path = parts
        base_name = obj_path.replace('\\', '/').rsplit('/', 1)[-1].lower()
        if base_name == 'data.json':
            data_blobs += 1
        elif base_name == 'seed-data.js' and sha not in seed_blobs:
            seed_blobs[sha] = obj_path
    violations: list[tuple[str, str]] = []
    if data_blobs:
        violations.append(('git history: data.json', f'data.json present in git history ({data_blobs} object entry/entries)'))
    bad_seed = 0
    for sha, obj_path in seed_blobs.items():
        blob = git_run(root, ['cat-file', 'blob', sha])
        if blob.returncode != 0:
            continue
        parsed = parse_seed_data(blob.stdout)
        if parsed is None or dataset_is_populated(parsed):
            bad_seed += 1
    if bad_seed:
        violations.append(('git history: seed-data.js', f'seed-data.js blob in git history contains personal data ({bad_seed} blob(s))'))
    return violations, 'history scanned'


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Scan yearly-plan repo for personal data and credential leaks.')
    parser.add_argument('--root', default=str(DEFAULT_ROOT), help='Repository root directory to scan')
    args = parser.parse_args(argv)

    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f'privacy check error: root directory not found: {root}', file=sys.stderr)
        return 2

    tree_violations, scanned = scan_tree(root)
    history_violations, history_note = scan_history(root)
    violations = tree_violations + history_violations

    if violations:
        print(f'privacy check FAILED ({len(violations)} issue(s)):')
        for rel_path, reason in violations:
            print(f'  - {rel_path}: {reason}')
        return 1

    print(f'privacy check passed ({scanned} text files scanned; {history_note})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
