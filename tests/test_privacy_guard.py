import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
CHECK_SCRIPT = REPO_ROOT / 'scripts' / 'privacy_check.py'

EMPTY_STARTER = {
    'schemaVersion': 2,
    'updatedAt': '',
    'yearlyCategories': ['Career', 'Personal'],
    'followUpGroups': ['AI & Agents'],
    'articleTopics': [],
    'years': [],
    'followUp': [],
    'articles': [],
}
POPULATED_STARTER = {
    **EMPTY_STARTER,
    'years': [
        {'year': 2024, 'motto': 'dummy motto', 'goals': [
            {'id': 'g1', 'title': 'dummy goal', 'category': 'Career', 'completed': False, 'notes': 'dummy note'},
        ]},
    ],
    'followUp': [
        {'id': 'f1', 'title': 'dummy item', 'group': 'AI & Agents', 'completed': False, 'notes': ''},
    ],
}
CLEAN_SW = "const CACHE_NAME = 'yearly-plan-pwa-v12';\nself.addEventListener('fetch', () => {});\n"
CLEAN_APP = (
    "function copyPairLink() {\n"
    "  const payload = { owner: 'o', repo: 'r', branch: 'main', path: 'data.json', autoSync: true };\n"
    "  return payload;\n"
    "}\n"
)


def seed_js(payload):
    return 'window.INITIAL_PLAN_DATA = ' + json.dumps(payload, indent=2) + ';\n'


class PrivacyGuardTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.write('seed-data.js', seed_js(EMPTY_STARTER))
        self.write('sw.js', CLEAN_SW)
        self.write('app.js', CLEAN_APP)
        self.write('README.md', '# Targets\n\nPublic app code only.\n')

    def tearDown(self):
        self._tmp.cleanup()

    def write(self, rel_path, content):
        target = self.root / rel_path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding='utf-8')
        return target

    def run_check(self, root=None):
        return subprocess.run(
            [sys.executable, str(CHECK_SCRIPT), '--root', str(root or self.root)],
            capture_output=True,
            text=True,
            encoding='utf-8',
            errors='ignore',
        )

    def test_clean_minimal_repo_passes(self):
        result = self.run_check()
        self.assertEqual(result.returncode, 0, msg=result.stdout + result.stderr)

    def test_dummy_data_json_fails(self):
        self.write('data.json', json.dumps(EMPTY_STARTER))
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('data.json', result.stdout)

    def test_dummy_populated_seed_data_fails(self):
        self.write('seed-data.js', seed_js(POPULATED_STARTER))
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('seed-data.js', result.stdout)
        self.assertNotIn('dummy goal', result.stdout)

    def test_dummy_token_pattern_fails_without_echoing_value(self):
        fake_token = 'ghp_' + 'a' * 36
        self.write('notes.txt', 'token test ' + fake_token + '\n')
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('notes.txt', result.stdout)
        self.assertNotIn(fake_token, result.stdout)

    def test_sw_data_json_reference_fails(self):
        self.write('sw.js', "const CACHE_NAME = 'v1';\nconst ASSETS = ['./data.json'];\n")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('sw.js', result.stdout)

    def test_app_public_data_fetch_fails(self):
        self.write('app.js', CLEAN_APP + "\nfetch('./data.json', { cache: 'no-store' });\n")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('app.js', result.stdout)

    def test_app_copy_pair_link_token_fails(self):
        self.write(
            'app.js',
            "function copyPairLink() {\n"
            "  const payload = { owner: c.owner, repo: c.repo, token: c.token, autoSync: true };\n"
            "  return payload;\n"
            "}\n",
        )
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('copyPairLink', result.stdout)

    def test_embedded_dataset_json_fails(self):
        self.write('export-backup.json', json.dumps(POPULATED_STARTER))
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('export-backup.json', result.stdout)

    @unittest.skipUnless(shutil.which('git'), 'git is required for history checks')
    def test_git_history_violation_fails(self):
        repo = self.root / 'history-fixture'
        repo.mkdir()
        (repo / 'seed-data.js').write_text(seed_js(EMPTY_STARTER), encoding='utf-8')
        (repo / 'data.json').write_text(json.dumps(EMPTY_STARTER), encoding='utf-8')
        git = ['git', '-C', str(repo)]
        subprocess.run(git + ['init', '-q'], check=True, capture_output=True)
        subprocess.run(git + ['add', '.'], check=True, capture_output=True)
        subprocess.run(
            git + ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'fixture'],
            check=True,
            capture_output=True,
        )
        (repo / 'data.json').unlink()
        result = self.run_check(repo)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('history', result.stdout.lower())
        self.assertIn('data.json', result.stdout)

    @unittest.skipUnless(shutil.which('git'), 'git is required for history checks')
    def test_git_history_populated_seed_blob_fails(self):
        repo = self.root / 'seed-history-fixture'
        repo.mkdir()
        (repo / 'seed-data.js').write_text(seed_js(POPULATED_STARTER), encoding='utf-8')
        git = ['git', '-C', str(repo)]
        subprocess.run(git + ['init', '-q'], check=True, capture_output=True)
        subprocess.run(git + ['add', '.'], check=True, capture_output=True)
        subprocess.run(
            git + ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'fixture'],
            check=True,
            capture_output=True,
        )
        (repo / 'seed-data.js').write_text(seed_js(EMPTY_STARTER), encoding='utf-8')
        result = self.run_check(repo)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('seed-data.js', result.stdout)
        self.assertNotIn('dummy goal', result.stdout)

    def test_repo_seed_data_is_empty_starter(self):
        text = (REPO_ROOT / 'seed-data.js').read_text(encoding='utf-8')
        payload = json.loads(text[text.find('{'):text.rfind('}') + 1])
        self.assertEqual(payload.get('years'), [])
        self.assertEqual(payload.get('followUp'), [])
        self.assertEqual(payload.get('articles'), [])
        self.assertFalse((REPO_ROOT / 'data.json').exists())
        self.assertFalse((REPO_ROOT / 'HANDOVER.md').exists())

    @unittest.skipUnless(shutil.which('node'), 'node is required for syntax checks')
    def test_node_syntax_checks(self):
        for name in ('app.js', 'sw.js', 'seed-data.js'):
            path = REPO_ROOT / name
            if not path.exists():
                self.skipTest(f'{name} not present in repo root')
            result = subprocess.run(['node', '--check', str(path)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, msg=f'{name}: {result.stderr}')


if __name__ == '__main__':
    unittest.main()
