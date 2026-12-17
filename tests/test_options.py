"""options.yml lists every setting ctm-libs reads, and nothing else.

The `ai-feedback:` and `ctm-assessment:` sections are read by read-settings.ts (the key lists) and by
`ctm.settings.*` calls in the Lua files. Both are compared with `_extensions/ctm-libs/options.yml`, in both
directions, and the allowed values and literal defaults of the Lua calls are compared too.
"""
import copy
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import options_drift as drift  # noqa: E402

EXTENSION = ROOT / '_extensions' / 'ctm-libs'
SETTINGS_TS = EXTENSION / 'read-settings.ts'

# Read in ctm-libs but written by the component that owns the section: pyodide-interaktiv declares it.
INTERNAL = {('settings', 'pyodide', 'packages')}


def code_reads():
    text = SETTINGS_TS.read_text(encoding='utf-8')
    names = {
        'ai-feedback': [n for constant in ('RUNTIME_KEYS', 'SWITCH_KEYS', 'BUILD_KEYS', 'POLICY_KEYS', 'DEPRECATED')
                        for n in drift.ts_names(text, constant)],
        'ctm-assessment': [n for constant in ('SHARED_KEYS', 'OWN_KEYS', 'known') for n in drift.ts_names(text, constant)],
    }
    reads = [drift.Read('settings', section, key, 'read-settings.ts', 0) for section, keys in names.items() for key in keys]
    calls = drift.settings_calls(EXTENSION, ['**/*.lua'])
    reads += [drift.Read('settings', call.section, call.key, call.file, call.line) for call in calls]
    return reads, calls


class Options(unittest.TestCase):
    def setUp(self):
        self.data = drift.load(EXTENSION / 'options.yml')
        self.reads, self.calls = code_reads()

    def test_the_file_matches_the_code_in_both_directions(self):
        problems = drift.compare(self.data, self.reads, self.calls, internal=INTERNAL)
        self.assertEqual(problems, [])

    def test_the_known_key_lists_are_found(self):
        # Guards the extraction: an empty list would make the drift test pass without checking anything.
        keys = {(read.section, read.key) for read in self.reads}
        for expected in (('ai-feedback', 'mode'), ('ai-feedback', 'without-ai'), ('ctm-assessment', 'stop-after'),
                         ('ctm-assessment', 'exam'), ('ctm-assessment', 'strict'), ('ctm-assessment', 'assets')):
            self.assertIn(expected, keys)

    def test_a_key_the_code_reads_but_the_file_lacks_is_reported(self):
        data = copy.deepcopy(self.data)
        data['options'] = [o for o in data['options'] if o['key'] != 'tab-links']
        problems = drift.compare(data, self.reads, self.calls, internal=INTERNAL)
        self.assertTrue(any('`tab-links`' in problem and 'does not declare' in problem for problem in problems), problems)

    def test_a_declared_key_that_no_code_reads_is_reported(self):
        data = copy.deepcopy(self.data)
        data['options'].append(dict(key='never-read', where='settings', section='ctm-assessment', type='boolean',
                                    description='Nothing reads this.', example='never-read: true'))
        problems = drift.compare(data, self.reads, self.calls, internal=INTERNAL)
        self.assertTrue(any('`never-read`' in problem and 'no code reads' in problem for problem in problems), problems)

    def test_changed_values_and_defaults_are_reported(self):
        data = copy.deepcopy(self.data)
        for option in data['options']:
            if option['key'] == 'assets':
                option['values'] = ['cdn', 'local', 'bundle']
                option['default'] = 'local'
        problems = drift.compare(data, self.reads, self.calls, internal=INTERNAL)
        self.assertTrue(any('allows' in problem and '`assets`' in problem for problem in problems), problems)
        self.assertTrue(any('defaults to' in problem and '`assets`' in problem for problem in problems), problems)

    def test_the_declared_defaults_of_boolean_settings_match_the_code(self):
        by_key = {(o.get('section'), o['key']): o for o in self.data['options']}
        self.assertIs(by_key[('ctm-assessment', 'tab-links')]['default'], True)
        self.assertIs(by_key[('ctm-assessment', 'markdown-lint')]['default'], False)

    def test_the_policy_selections_accept_a_name_or_a_mapping(self):
        # read-settings.ts takes a policy name or a mapping from component to policy name; a type of
        # `string` would tell authors that a mapping is wrong.
        by_key = {o['key']: o for o in self.data['options'] if o.get('section') == 'ai-feedback'}
        for key in ('policy', 'generation-policy', 'project-policy', 'page-policy'):
            self.assertEqual(by_key[key]['type'], 'json', key)
        for key in ('policy', 'generation-policy'):
            self.assertIn('mapping', by_key[key]['description'], key)


if __name__ == '__main__':
    unittest.main()
