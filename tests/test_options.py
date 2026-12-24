"""options.yml lists every setting ctm-libs reads, and nothing else.

The `ai-feedback:` and `ctm-assessment:` sections are read by read-settings.ts (the key lists) and by
`ctm.settings.*` calls in the Lua files. Both are compared with `_extensions/ctm-libs/options.yml`, in both
directions, and the allowed values and literal defaults of the Lua calls are compared too. The settings table
of docs/reference.md names every key of these two sections that options.yml declares.
"""
import copy
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import options_drift as drift  # noqa: E402

EXTENSION = ROOT / '_extensions' / 'ctm-libs'
SETTINGS_TS = EXTENSION / 'read-settings.ts'
REFERENCE = ROOT / 'docs' / 'reference.md'
# The sections whose keys ctm-libs owns, so its reference must name every one of them.
OWN_SECTIONS = ('ctm-assessment', 'ai-feedback')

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


def settings_table(text):
    """The rows of the table under `## Settings` in docs/reference.md, as {section: the row's keys cell}."""
    part = text.split('\n## Settings\n', 1)[1].split('\n## ', 1)[0]
    rows = {}
    for line in part.splitlines():
        match = re.match(r'\|\s*`([a-z-]+)`\s*\|(.*)\|\s*$', line)
        if match:
            rows[match.group(1)] = match.group(2)
    return rows


def undocumented(data, rows):
    """The current settings keys of ctm-libs' own sections that their row of the settings table does not name."""
    problems = []
    for option in data['options']:
        section = option.get('section')
        if option['where'] != 'settings' or section not in OWN_SECTIONS or option.get('deprecated'):
            continue
        if '`%s`' % option['key'] not in rows.get(section, ''):
            problems.append('docs/reference.md: the `%s` row of the settings table does not name `%s`'
                            % (section, option['key']))
    return problems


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

    def test_the_shared_settings_are_listed_for_every_component_section(self):
        # The sections of the components, as lua/settings.lua lists them: each takes lang and save, and
        # stop-after where a check can take long.
        text = (EXTENSION / 'lua' / 'settings.lua').read_text(encoding='utf-8')
        listed = re.findall(r'"([a-z-]+)"', re.search(r'M\.SECTIONS = \{(.*?)\}', text).group(1))
        components = sorted(set(listed) - set(OWN_SECTIONS))
        self.assertIn('choice-exercise', components)
        by_key = {o['key']: o for o in self.data['options'] if o.get('section') == 'ctm-assessment'}
        for key in ('lang', 'save'):
            self.assertEqual(sorted(by_key[key]['also-in']), components, key)
        # A choice question is checked at once: there is no check to stop.
        self.assertEqual(sorted(by_key['stop-after']['also-in']), [c for c in components if c != 'choice-exercise'])

    def test_the_policy_selections_accept_a_name_or_a_mapping(self):
        # read-settings.ts takes a policy name or a mapping from component to policy name; a type of
        # `string` would tell authors that a mapping is wrong.
        by_key = {o['key']: o for o in self.data['options'] if o.get('section') == 'ai-feedback'}
        for key in ('policy', 'generation-policy', 'project-policy', 'page-policy'):
            self.assertEqual(by_key[key]['type'], 'json', key)
        for key in ('policy', 'generation-policy'):
            self.assertIn('mapping', by_key[key]['description'], key)


class ReferenceTable(unittest.TestCase):
    def setUp(self):
        self.data = drift.load(EXTENSION / 'options.yml')
        self.rows = settings_table(REFERENCE.read_text(encoding='utf-8'))

    def test_the_settings_table_names_every_key_of_the_libraries_own_sections(self):
        self.assertEqual(undocumented(self.data, self.rows), [])

    def test_the_table_is_found(self):
        # Guards the extraction: without rows every key would count as missing, without a row none would be checked.
        for section in OWN_SECTIONS + ('math-exercise', 'py-exercise', 'choice-exercise', 'stack', 'pyodide'):
            self.assertIn(section, self.rows)
        self.assertIn('`storage-key`', self.rows['ctm-assessment'])

    def test_a_key_missing_from_its_row_is_reported(self):
        rows = dict(self.rows, **{'ai-feedback': self.rows['ai-feedback'].replace('`similar`', 'similar')})
        self.assertEqual(undocumented(self.data, rows),
                         ['docs/reference.md: the `ai-feedback` row of the settings table does not name `similar`'])

    def test_deprecated_keys_need_no_row_entry(self):
        # The same key missing from its row: reported while it is current, not once options.yml marks it deprecated.
        rows = dict(self.rows, **{'ai-feedback': self.rows['ai-feedback'].replace('`similar`', 'similar')})
        data = copy.deepcopy(self.data)
        self.assertEqual(len(undocumented(data, rows)), 1)
        for option in data['options']:
            if option.get('section') == 'ai-feedback' and option['key'] == 'similar':
                option['deprecated'] = 'Use policy.'
        self.assertEqual(undocumented(data, rows), [])


if __name__ == '__main__':
    unittest.main()
