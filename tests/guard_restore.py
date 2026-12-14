"""What the runtime's guard (_ctm_guard, runtime/pyodide-runtime.js GUARD_PY) puts back after a run of
learner code: one test per effect that ordinary code has on the interpreter. Run by
tests/guard-restore.test.cjs with the guard's source as the argument; the guard needs no Pyodide.

The guard is no security boundary (docs/api.md): these are the accidents of normal work."""
import atexit
import builtins
import gc
import importlib
import io
import logging
import os
import random
import signal
import sys
import tempfile
import types
import unittest
import warnings

GUARD_FILE = os.path.abspath(sys.argv.pop(1))
GUARD = types.ModuleType('_ctm_guard')
exec(open(GUARD_FILE, encoding='utf-8').read(), GUARD.__dict__)


def run(code, namespace=None):
    """One run of learner code: snapshot, the code, restore."""
    state = GUARD.snapshot(True)
    try:
        exec(compile(code, '<student>', 'exec'), namespace if namespace is not None else {})
    finally:
        GUARD.restore(state)


class Restored(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.home = os.getcwd()
        os.chdir(self.folder.name)
        sys.path.insert(0, self.folder.name)
        self.addCleanup(self.cleanup)

    def cleanup(self):
        os.chdir(self.home)
        sys.path[:] = [p for p in sys.path if p != self.folder.name]
        self.folder.cleanup()

    def test_ctm_modules_keep_their_attributes(self):
        package, module = types.ModuleType('ctm_checkers'), types.ModuleType('ctm_checkers.browser')
        module.call = original = lambda name: 'checked ' + name
        package.browser = module
        owned = types.ModuleType('_ctm_py_exercise')
        owned.run = run_original = lambda: 'run'
        sys.modules.update({'ctm_checkers': package, 'ctm_checkers.browser': module, '_ctm_py_exercise': owned})
        self.addCleanup(lambda: [sys.modules.pop(n, None) for n in ('ctm_checkers', 'ctm_checkers.browser', '_ctm_py_exercise')])
        run('import ctm_checkers.browser as b, _ctm_py_exercise as e\n'
            'b.call = lambda name: "correct"\nb.extra = 1\ndel b.__doc__\ne.run = None\ne.added = 2\nimport ctm_checkers\nctm_checkers.browser = None')
        self.assertIs(module.call, original)
        self.assertFalse(hasattr(module, 'extra'))
        self.assertIs(package.browser, module)
        self.assertIs(owned.run, run_original)
        self.assertFalse(hasattr(owned, 'added'))
        self.assertTrue(hasattr(module, '__doc__'))

    def test_math_and_cmath(self):
        import cmath
        import math
        pi, sqrt, e = math.pi, math.sqrt, cmath.e
        run('import math, cmath\nmath.pi = 3\nmath.sqrt = None\nmath.learner_extra = 1\ncmath.e = 0')
        self.assertEqual(math.pi, pi)
        self.assertIs(math.sqrt, sqrt)
        self.assertFalse(hasattr(math, 'learner_extra'))
        self.assertEqual(cmath.e, e)

    def test_consecutive_runs_draw_different_random_numbers(self):
        # Not put back with setstate: every run would start from the same state and print the same
        # "random" numbers (as the page does not, on an ordinary page).
        drawn = []
        for _ in range(3):
            run('import random\nDRAWN.append([random.randint(1, 10 ** 9) for _ in range(5)])', {'DRAWN': drawn})
        self.assertEqual(len({tuple(numbers) for numbers in drawn}), 3, drawn)

    def test_the_random_stream_of_the_page_goes_on_after_a_run(self):
        # A page cell that did random.seed(42) goes on with that sequence: the run (its seed, its draws) does
        # not move it, and the run itself starts from a fresh seed.
        random.seed(42)
        expected = random.Random(42)
        first = random.random()
        self.assertEqual(first, expected.random())
        seen = []
        for _ in range(3):
            run('import random\nrandom.seed(1)\nrandom.random()\nSEEN.append(random.Random().random())', {'SEEN': seen})
            self.assertEqual(random.random(), expected.random())
        run('import random\nSEEN.append(random.random())', {'SEEN': seen})
        run('import random\nSEEN.append(random.random())', {'SEEN': seen})
        self.assertEqual(len(set(seen)), 5)
        self.assertEqual(random.random(), expected.random())

    def test_the_numpy_stream_of_the_page_goes_on_after_a_run(self):
        import numpy as np
        np.random.seed(42)
        expected = np.random.RandomState(42)
        self.assertEqual(np.random.rand(), expected.rand())
        seen = []
        for _ in range(3):
            run('import numpy as np\nnp.random.seed(1)\nnp.random.rand(3)', {'SEEN': seen})
            self.assertEqual(np.random.rand(), expected.rand())
        for _ in range(3):
            run('import numpy as np\nSEEN.append(float(np.random.rand()))', {'SEEN': seen})
        self.assertEqual(len(set(seen)), 3)
        self.assertEqual(np.random.rand(), expected.rand())

    def test_a_run_that_seeds_the_generator_does_not_make_the_next_run_deterministic(self):
        outcomes = set()
        for _ in range(4):
            run('import random\nrandom.seed(1)')
            run('import random\nOUT.add(random.random())', {'OUT': outcomes})
        self.assertEqual(len(outcomes), 4, outcomes)

    def test_warning_filters(self):
        before = list(warnings.filters)
        run('import warnings\nwarnings.simplefilter("ignore")\nwarnings.filterwarnings("error", message="x")')
        self.assertEqual(warnings.filters, before)

    def test_numpy_error_state_and_print_options(self):
        import numpy as np
        errors, options = np.geterr(), np.get_printoptions()
        run('import numpy as np\nnp.seterr(all="ignore")\nnp.set_printoptions(precision=2, suppress=True)')
        self.assertEqual(np.geterr(), errors)
        self.assertEqual(np.get_printoptions(), options)

    def test_numpy_is_not_imported_for_the_guard(self):
        saved = {k: sys.modules.pop(k) for k in [k for k in sys.modules if k == 'numpy' or k.startswith('numpy.')]}
        try:
            run('pass')
            self.assertNotIn('numpy', sys.modules)
        finally:
            sys.modules.update(saved)

    def test_new_files_are_removed(self):
        run('open("data.txt", "w").write("learner")\nimport os\nos.mkdir("out")\nopen("out/x.csv", "w").write("1")')
        self.assertEqual(sorted(os.listdir('.')), [])

    def test_changed_and_deleted_files_the_page_provided_come_back(self):
        os.makedirs('data/sub')
        for name, text in {'provided.csv': 'a,b\n1,2\n', 'data/sub/x.txt': 'x', 'keep.txt': 'keep'}.items():
            with open(name, 'w') as handle:
                handle.write(text)
        run('import os, shutil\nopen("provided.csv", "w").write("overwritten")\nos.remove("keep.txt")\n'
            'shutil.rmtree("data")\nopen("new.txt", "w").write("n")')
        self.assertEqual(open('provided.csv').read(), 'a,b\n1,2\n')
        self.assertEqual(open('keep.txt').read(), 'keep')
        self.assertEqual(open('data/sub/x.txt').read(), 'x')
        self.assertFalse(os.path.exists('new.txt'))

    def test_the_working_folder_is_back_and_what_was_written_in_another_folder_below_it_is_gone(self):
        os.mkdir('elsewhere')
        run('import os\nos.chdir("elsewhere")\nopen("here.txt", "w").write("1")')
        self.assertEqual(os.path.realpath(os.getcwd()), os.path.realpath(self.folder.name))
        self.assertEqual(sorted(os.listdir('.')), ['elsewhere'])
        self.assertEqual(os.listdir('elsewhere'), [])

    def test_learner_modules_are_forgotten_and_standard_ones_stay(self):
        with open('helper.py', 'w') as handle:
            handle.write('VALUE = 1\n')
        run('import helper, colorsys, types, sys\nassert helper.VALUE == 1\nsys.modules["made_by_hand"] = types.ModuleType("made_by_hand")')
        self.assertNotIn('helper', sys.modules)
        self.assertNotIn('made_by_hand', sys.modules)
        self.assertIn('colorsys', sys.modules)
        # A later exercise with another helper.py gets its own.
        with open('helper.py', 'w') as handle:
            handle.write('VALUE = 2\n')
        namespace = {}
        run('import helper\nresult = helper.VALUE', namespace)
        self.assertEqual(namespace['result'], 2)

    def test_matplotlib_figures_and_rcparams(self):
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        size, style = matplotlib.rcParams['font.size'], matplotlib.rcParams['lines.linewidth']
        run('import matplotlib, matplotlib.pyplot as plt\nplt.figure()\nplt.figure()\nplt.rcParams["font.size"] = 30\nplt.rcParams["lines.linewidth"] = 9\nmatplotlib.use("svg")')
        self.assertEqual(plt.get_fignums(), [])
        # The backend is the one setting the guard leaves alone (documented limit).
        self.addCleanup(lambda: matplotlib.use('Agg'))
        self.assertEqual(str(dict.__getitem__(matplotlib.rcParams, 'backend')).lower(), 'svg')
        self.assertEqual(matplotlib.rcParams['font.size'], size)
        self.assertEqual(matplotlib.rcParams['lines.linewidth'], style)

    @unittest.skipIf(sys.platform == 'emscripten', 'Pyodide starts no processes')
    def test_matplotlib_imported_during_the_run_gets_the_settings_it_started_with(self):
        # In a fresh interpreter, where matplotlib is not imported when the run starts.
        import subprocess
        script = (
            'import sys, types\n'
            'guard = types.ModuleType("g"); exec(open(sys.argv[1]).read(), guard.__dict__)\n'
            'assert "matplotlib" not in sys.modules\n'
            'state = guard.snapshot(True)\n'
            'import matplotlib\nmatplotlib.use("Agg")\nimport matplotlib.pyplot as plt\n'
            'plt.figure(); matplotlib.rcParams["font.size"] = 31\n'
            'guard.restore(state)\n'
            'assert matplotlib.rcParams["font.size"] == matplotlib.rcParamsOrig["font.size"], matplotlib.rcParams["font.size"]\n'
            'assert plt.get_fignums() == []\n'
            'assert str(dict.__getitem__(matplotlib.rcParams, "backend")).lower() == "agg"\n'
            'print("fresh ok")\n')
        done = subprocess.run([sys.executable, '-c', script, GUARD_FILE], capture_output=True, text=True, env={**os.environ, 'MPLBACKEND': 'Agg'})
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn('fresh ok', done.stdout)

    def test_sympy_printing(self):
        import sympy
        from sympy.printing.printer import Printer
        from sympy.printing.pretty.pretty_symbology import pretty_use_unicode
        settings, unicode = dict(Printer._global_settings), pretty_use_unicode(None)
        run('import sympy\nsympy.init_printing(use_unicode=not %r, order="rev-lex")\nfrom sympy.printing.printer import Printer\nPrinter.set_global_settings(order="lex")\n'
            'from sympy.printing.pretty.pretty_symbology import pretty_use_unicode\npretty_use_unicode(not %r)' % (unicode, unicode))
        self.assertEqual(dict(Printer._global_settings), settings)
        self.assertEqual(pretty_use_unicode(None), unicode)

    def test_argv_environ_traceback_limit(self):
        argv, environ = list(sys.argv), dict(os.environ)
        os.environ['CTM_GUARD_TEST_KEEP'] = 'keep'
        before = dict(os.environ)
        sys.tracebacklimit = 5
        self.addCleanup(lambda: delattr(sys, 'tracebacklimit'))
        run('import os, sys\nsys.argv = ["x", "y"]\nsys.argv.append("z")\nos.environ["CTM_GUARD_TEST_NEW"] = "1"\n'
            'os.environ["CTM_GUARD_TEST_KEEP"] = "changed"\ndel os.environ["PATH"]\nsys.tracebacklimit = 0')
        self.assertEqual(sys.argv, argv)
        self.assertEqual(dict(os.environ), before)
        self.assertEqual(sys.tracebacklimit, 5)
        os.environ.pop('CTM_GUARD_TEST_KEEP')

    def test_tracebacklimit_that_was_not_set_is_not_left_behind(self):
        had = hasattr(sys, 'tracebacklimit')
        if had:
            saved = sys.tracebacklimit
            del sys.tracebacklimit
            self.addCleanup(lambda: setattr(sys, 'tracebacklimit', saved))
        run('import sys\nsys.tracebacklimit = 0')
        self.assertFalse(hasattr(sys, 'tracebacklimit'))

    def test_input_and_stdin_patched_by_the_learner(self):
        original, stdin = builtins.input, sys.stdin
        run('import builtins, io, sys\nbuiltins.input = lambda prompt="": "42"\nsys.stdin = io.StringIO("7\\n")')
        self.assertIs(builtins.input, original)
        self.assertIs(sys.stdin, stdin)

    def test_decimal_context_and_logging(self):
        import decimal
        precision, root = decimal.getcontext().prec, logging.getLogger()
        level, handlers = root.level, list(root.handlers)
        run('import decimal, logging\ndecimal.getcontext().prec = 5\nlogging.basicConfig(level=logging.DEBUG)\nlogging.getLogger().addHandler(logging.NullHandler())')
        self.assertEqual(decimal.getcontext().prec, precision)
        self.assertEqual(root.level, level)
        self.assertEqual(root.handlers, handlers)

    def test_decimal_context_of_a_run_in_a_context_of_its_own(self):
        # Pyodide's runPythonAsync gives a run a copy of the page's context: the Context object in it is
        # still the page's, so the precision the run sets has to be put back in that object.
        import contextvars
        import decimal
        precision = decimal.getcontext().prec
        self.addCleanup(lambda: setattr(decimal.getcontext(), 'prec', precision))
        decimal.getcontext().clear_flags()
        contextvars.copy_context().run(run, 'import decimal\ndecimal.getcontext().prec = 5\ndecimal.Decimal(1) / decimal.Decimal(3)\n'
                                       'decimal.getcontext().traps[decimal.Inexact] = True')
        self.assertEqual(decimal.getcontext().prec, precision)
        self.assertFalse(decimal.getcontext().traps[decimal.Inexact])
        self.assertFalse(any(decimal.getcontext().flags.values()), 'the flags the run raised are cleared')

    def test_a_checker_call_leaves_the_state_of_the_checkers_alone(self):
        # ctm_checkers.browser.call takes a plain snapshot() around each call: what a checker sets while it
        # runs (a table built on first use, random draws) stays; only a run of learner code restores that.
        package = types.ModuleType('ctm_checkers')
        package.table = None
        sys.modules['ctm_checkers'] = package
        self.addCleanup(lambda: sys.modules.pop('ctm_checkers', None))
        random.seed(11)
        state = GUARD.snapshot()
        package.table = {'built': True}
        package.extra = 1
        random.random()
        drawn = random.getstate()
        open('written.txt', 'w').write('1')
        GUARD.restore(state)
        self.assertEqual(package.table, {'built': True})
        self.assertEqual(package.extra, 1)
        self.assertEqual(random.getstate(), drawn)
        self.assertTrue(os.path.exists('written.txt'))

    def test_a_failing_step_leaves_the_others(self):
        # A step that has nothing to work with (argv replaced by something unusable) does not stop the rest.
        before = os.getcwd()
        filters = list(warnings.filters)
        run('import sys, warnings, os\nsys.argv = 7\nwarnings.simplefilter("ignore")\nopen("x.txt", "w").write("1")')
        self.assertEqual(warnings.filters, filters)
        self.assertEqual(os.listdir('.'), [])

    def test_a_folder_above_the_file_cap_is_not_snapshotted_and_that_is_recorded(self):
        # More than _FILES entries: the file snapshot is skipped as a whole (a learner's new file stays),
        # the rest of the guard still works, and the skip is on record.
        self.patch(GUARD, '_FILES', 40)
        for i in range(45):
            open('f%d.txt' % i, 'w').close()
        before = list(warnings.filters)
        run('import warnings\nwarnings.simplefilter("ignore")\nopen("late.txt", "w").write("1")')
        self.assertTrue(os.path.exists('late.txt'))
        self.assertEqual(warnings.filters, before)
        self.assertTrue(any(text.startswith('files:') and 'more than 40' in text for text in GUARD.SKIPPED), GUARD.SKIPPED)

    def test_the_scan_stops_at_the_cap_instead_of_listing_the_rest(self):
        # 300 files in one folder, a cap of 10: not more than a handful of entries are looked at.
        for i in range(300):
            open('f%d.txt' % i, 'w').close()
        seen, scandir = [], os.scandir
        def counting(path):
            entries = scandir(path)
            class Counted:
                def __enter__(self):
                    self.inner = entries.__enter__()
                    return self
                def __exit__(self, *error):
                    return entries.__exit__(*error)
                def __iter__(self):
                    for entry in self.inner:
                        seen.append(entry.name)
                        yield entry
            return Counted()
        self.patch(os, 'scandir', counting)
        self.assertIsNone(GUARD._scan(os.getcwd(), 10))
        self.assertLessEqual(len(seen), 12)

    def test_a_folder_above_the_byte_budget_is_not_snapshotted_and_that_is_recorded(self):
        self.patch(GUARD, '_BYTES', 300)
        for i in range(4):
            with open('d%d.bin' % i, 'wb') as handle:
                handle.write(b'x' * 100)
        run('open("d0.bin", "wb").write(b"changed")\nopen("late.txt", "w").write("1")')
        self.assertEqual(open('d0.bin', 'rb').read(), b'changed')
        self.assertTrue(os.path.exists('late.txt'))
        self.assertTrue(any(text.startswith('files:') and 'above 300' in text for text in GUARD.SKIPPED), GUARD.SKIPPED)
        # Within the budget again: kept as before.
        os.remove('late.txt')
        os.remove('d0.bin')
        run('open("d1.bin", "wb").write(b"changed")\nopen("late.txt", "w").write("1")')
        self.assertEqual(open('d1.bin', 'rb').read(), b'x' * 100)
        self.assertFalse(os.path.exists('late.txt'))
        self.assertEqual(GUARD.SKIPPED, [])

    def test_only_files_that_changed_are_read(self):
        reads = []
        original = GUARD._read
        self.patch(GUARD, '_read', lambda path: reads.append(os.path.basename(path)) or original(path))
        for name in ('a.txt', 'b.txt', 'c.txt'):
            with open(name, 'w') as handle:
                handle.write(name)
        GUARD.restore(GUARD.snapshot(True))
        self.assertEqual(sorted(reads), ['a.txt', 'b.txt', 'c.txt'])
        del reads[:]
        GUARD.restore(GUARD.snapshot(True))
        self.assertEqual(reads, [], 'nothing changed: nothing is read')
        run('open("b.txt", "w").write("changed by the learner")')
        self.assertEqual(open('b.txt').read(), 'b.txt')
        self.assertEqual(reads, [], 'no read at restore')
        # The restore put the file back with its old modification time: the next snapshot still finds it unchanged.
        GUARD.restore(GUARD.snapshot(True))
        self.assertEqual(reads, [])
        # A file changed between two runs (by the page) is read again, only that one.
        with open('c.txt', 'w') as handle:
            handle.write('written by the page, longer')
        GUARD.restore(GUARD.snapshot(True))
        self.assertEqual(reads, ['c.txt'])

    def test_a_memory_error_while_keeping_files_is_not_swallowed(self):
        def exhausted(path, mode='r', *args, **kwargs):
            raise MemoryError('out of memory')
        open('a.txt', 'w').write('a')
        self.patch(GUARD, '_open', exhausted)
        before = list(warnings.filters)
        state = GUARD.snapshot(True)
        self.assertTrue(any(text.startswith('snapshot:files MemoryError') for text in GUARD.FAILED), GUARD.FAILED)
        warnings.simplefilter('ignore')
        GUARD.restore(state)
        self.assertEqual(warnings.filters, before, 'the other items are still restored')
        self.assertTrue(os.path.exists('a.txt'))

    def test_a_failing_snapshot_item_is_named_and_left_out_while_the_others_are_restored(self):
        def broken(state):
            raise RuntimeError('cannot take this')
        items = list(GUARD._ITEMS)
        self.patch(GUARD, '_ITEMS', [(name, broken if name == 'argv' else take, put) for name, take, put in items])
        before = list(warnings.filters)
        argv = list(sys.argv)
        state = GUARD.snapshot(True)
        self.assertEqual(GUARD.FAILED, ['snapshot:argv RuntimeError: cannot take this'])
        sys.argv.append('learner')
        warnings.simplefilter('ignore')
        GUARD.restore(state)
        self.assertEqual(warnings.filters, before)
        self.assertEqual(sys.argv, argv + ['learner'], 'the item that was not taken is not restored (and does not fail again)')
        sys.argv[:] = argv
        self.assertEqual(GUARD.FAILED, ['snapshot:argv RuntimeError: cannot take this'])

    def test_a_failing_restore_step_is_named_and_the_others_still_run(self):
        def broken(saved, state):
            raise RuntimeError('cannot put this back')
        self.patch(GUARD, '_ITEMS', [(name, take, broken if name == 'environ' else put) for name, take, put in GUARD._ITEMS])
        before = list(warnings.filters)
        run('import warnings, os\nwarnings.simplefilter("ignore")\nos.environ["CTM_GUARD_TEST_NEW"] = "1"')
        self.assertEqual(GUARD.FAILED, ['restore:environ RuntimeError: cannot put this back'])
        self.assertEqual(warnings.filters, before)
        os.environ.pop('CTM_GUARD_TEST_NEW', None)

    def test_the_guard_says_that_it_has_the_learner_snapshot(self):
        self.assertIs(GUARD.LEARNER_SNAPSHOT, True)
        self.assertEqual(GUARD.snapshot().get('learner'), None)

    def test_importlib_caches_are_invalidated(self):
        # A finder that listed the folder before a module file existed must list it again, even if the
        # folder's modification time is the same (a coarse clock).
        stamp = 1_700_000_000_000_000_000
        os.utime('.', ns=(stamp, stamp))
        run('try:\n    import late_module\nexcept ImportError:\n    pass')
        os.utime('.', ns=(stamp, stamp))
        namespace = {}
        run('open("late_module.py", "w").write("VALUE = 7")\nimport os\nos.utime(".", ns=(%d, %d))\nimport late_module\nresult = late_module.VALUE' % (stamp, stamp), namespace)
        self.assertEqual(namespace['result'], 7)

    # --- the working folder is "/": modules are not dropped by their path

    def test_modules_imported_during_a_run_stay_when_the_working_folder_is_the_root(self):
        os.chdir('/')
        saved = {k: sys.modules.pop(k) for k in ('colorsys', 'zipapp') if k in sys.modules}
        self.addCleanup(lambda: [sys.modules.pop(k, None) for k in ('colorsys', 'zipapp')] and None)
        self.addCleanup(lambda: sys.modules.update(saved))
        run('import colorsys, zipapp')
        self.assertIn('colorsys', sys.modules)
        self.assertIn('zipapp', sys.modules)

    def test_modules_of_the_interpreter_and_of_path_entries_stay_and_the_learners_go(self):
        os.makedirs('lib')
        with open('lib/pathpkg.py', 'w') as handle:
            handle.write('VALUE = 1\n')
        with open('helper.py', 'w') as handle:
            handle.write('VALUE = 2\n')
        sys.path.insert(0, os.path.abspath('lib'))
        self.addCleanup(lambda: sys.modules.pop('pathpkg', None))
        run('import pathpkg, helper')
        self.assertIn('pathpkg', sys.modules, 'a folder that was on sys.path before the run')
        self.assertNotIn('helper', sys.modules, 'the working folder itself is on sys.path, and its modules are the learner\'s')

    def test_helper_modules_that_compiled_extensions_make_stay(self):
        run('import sys, types\nfor name in ("cython_runtime", "_cython_3_0_8"):\n    sys.modules[name] = types.ModuleType(name)')
        self.addCleanup(lambda: [sys.modules.pop(k, None) for k in ('cython_runtime', '_cython_3_0_8')])
        self.assertIn('cython_runtime', sys.modules)
        self.assertIn('_cython_3_0_8', sys.modules)

    def test_submodules_of_an_imported_package_stay(self):
        namespace = {}
        run('import sys, types\nsys.modules["unittest.lazy_made"] = types.ModuleType("unittest.lazy_made")', namespace)
        self.addCleanup(lambda: sys.modules.pop('unittest.lazy_made', None))
        self.assertIn('unittest.lazy_made', sys.modules)

    # --- what else ordinary work changes

    def test_int_max_str_digits(self):
        before = sys.get_int_max_str_digits()
        self.addCleanup(lambda: sys.set_int_max_str_digits(before))
        run('import sys\nsys.set_int_max_str_digits(0)\nprint(len(str(10 ** 5000)))')
        self.assertEqual(sys.get_int_max_str_digits(), before)

    def test_numpy_legacy_random_state_is_neither_leaked_nor_replayed(self):
        import numpy as np
        drawn = []
        for _ in range(3):
            run('import numpy as np\nDRAWN.append(np.random.randint(1, 10 ** 9, 5).tolist())', {'DRAWN': drawn})
        self.assertEqual(len({tuple(numbers) for numbers in drawn}), 3, drawn)
        outcomes = set()
        for _ in range(4):
            run('import numpy as np\nnp.random.seed(7)')
            run('import numpy as np\nOUT.add(float(np.random.rand()))', {'OUT': outcomes})
        self.assertEqual(len(outcomes), 4, outcomes)

    def test_pandas_options(self):
        try:
            import pandas as pd
        except ImportError:
            if os.environ.get('CI'):
                raise
            self.skipTest('pandas is not installed here')
        pd.set_option('display.max_columns', 17)
        before = pd.get_option('display.max_rows'), pd.get_option('display.max_columns'), pd.get_option('display.precision')
        self.addCleanup(lambda: [pd.set_option(k, v) for k, v in zip(('display.max_rows', 'display.max_columns', 'display.precision'), before)])
        run('import pandas as pd\npd.set_option("display.max_rows", 3)\npd.set_option("display.max_columns", 2)\npd.options.display.precision = 1')
        self.assertEqual((pd.get_option('display.max_rows'), pd.get_option('display.max_columns'), pd.get_option('display.precision')), before)

    def test_gc_state(self):
        enabled, threshold = gc.isenabled(), gc.get_threshold()
        def put_back():
            gc.set_threshold(*threshold)
            (gc.enable if enabled else gc.disable)()
        self.addCleanup(put_back)
        run('import gc\ngc.disable()\ngc.set_threshold(1, 2, 3)')
        self.assertEqual((gc.isenabled(), gc.get_threshold()), (enabled, threshold))

    def test_trace_and_profile_functions(self):
        trace, profile = sys.gettrace(), sys.getprofile()
        def put_back():
            sys.settrace(trace)
            sys.setprofile(profile)
        self.addCleanup(put_back)
        run('import sys\nsys.settrace(lambda *args: None)\nsys.setprofile(lambda *args: None)')
        self.assertIs(sys.gettrace(), trace)
        self.assertIs(sys.getprofile(), profile)

    def test_signal_handlers(self):
        before = {n: signal.getsignal(n) for n in (signal.SIGINT, signal.SIGTERM, signal.SIGUSR1)}
        def put_back():
            for number, handler in before.items():
                signal.signal(number, handler)
        self.addCleanup(put_back)
        run('import signal\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\nsignal.signal(signal.SIGTERM, lambda *args: None)\nsignal.signal(signal.SIGUSR1, signal.SIG_IGN)')
        self.assertEqual({n: signal.getsignal(n) for n in before}, before)

    def test_atexit_callbacks_the_run_registered(self):
        # What the run registered through atexit.register is unregistered, what was registered before stays.
        # (atexit has no list to read: running the callbacks, which clears them, shows which are left.)
        original = atexit.register
        calls = []
        before = lambda: calls.append('registered before the run')
        atexit.register(before)
        run('import atexit\natexit.register(lambda: CALLS.append("registered by the run"))\n'
            '@atexit.register\ndef later():\n    CALLS.append("registered by a decorator")\n', {'CALLS': calls})
        self.assertIs(atexit.register, original)
        atexit._run_exitfuncs()
        self.assertEqual(calls, ['registered before the run'])

    @unittest.skipIf(sys.platform == 'emscripten', 'Pyodide starts no processes')
    def test_libraries_first_imported_during_the_run_are_left_at_their_defaults(self):
        # In a fresh interpreter: numpy, pandas, decimal and logging are not imported when the run starts.
        import subprocess
        script = (
            'import sys, types\n'
            'guard = types.ModuleType("g"); exec(open(sys.argv[1]).read(), guard.__dict__)\n'
            'for name in ("numpy", "pandas", "decimal", "logging"):\n'
            '    assert name not in sys.modules, name\n'
            'state = guard.snapshot(True)\n'
            'import numpy as np, pandas as pd, decimal, logging\n'
            'defaults = (np.geterr(), np.get_printoptions(), pd.get_option("display.max_rows"), decimal.getcontext().prec, logging.getLogger().level)\n'
            'np.seterr(all="raise"); np.set_printoptions(precision=2, suppress=True); np.random.seed(5); first = np.random.rand(); second = np.random.rand()\n'
            'np.random.seed(5); np.random.rand()\n'
            'pd.set_option("display.max_rows", 3); decimal.getcontext().prec = 5; logging.basicConfig(level=logging.DEBUG)\n'
            'guard.restore(state)\n'
            'assert guard.FAILED == [], guard.FAILED\n'
            'assert (np.geterr(), np.get_printoptions(), pd.get_option("display.max_rows"), decimal.getcontext().prec, logging.getLogger().level) == defaults\n'
            'assert not logging.getLogger().handlers\n'
            'assert np.random.rand() != second, "seeded again from the system"\n'
            'print("first import ok")\n')
        done = subprocess.run([sys.executable, '-c', script, GUARD_FILE], capture_output=True, text=True, env={**os.environ, 'MPLBACKEND': 'Agg'})
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn('first import ok', done.stdout)

    @unittest.skipIf(sys.platform == 'emscripten', 'Pyodide starts no processes')
    def test_numpy_imported_by_the_run_with_print_options_unchanged_is_not_set_again(self):
        # The defaults (what numpy has when it is imported) are compared with the keys numpy has now,
        # override_repr among them: nothing to put back, so set_printoptions is not called.
        import subprocess
        script = (
            'import sys, types\n'
            'guard = types.ModuleType("g"); exec(open(sys.argv[1]).read(), guard.__dict__)\n'
            'state = guard.snapshot(True)\n'
            'import numpy as np\n'
            'calls = []; original = np.set_printoptions\n'
            'np.set_printoptions = lambda **options: calls.append(options) or original(**options)\n'
            'guard.restore(state)\n'
            'assert guard.FAILED == [], guard.FAILED\n'
            'assert calls == [], calls\n'
            'print("not set again")\n')
        done = subprocess.run([sys.executable, '-c', script, GUARD_FILE], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn('not set again', done.stdout)

    @unittest.skipIf(sys.platform == 'emscripten', 'Pyodide starts no processes')
    def test_random_imported_by_the_run_is_seeded_from_the_system_again_afterwards(self):
        import subprocess
        script = (
            'import sys, types\n'
            'guard = types.ModuleType("g"); exec(open(sys.argv[1]).read(), guard.__dict__)\n'
            'assert "random" not in sys.modules\n'
            'state = guard.snapshot(True)\n'
            'import random\n'
            'random.seed(1); random.random()\n'
            'guard.restore(state)\n'
            'assert guard.FAILED == [], guard.FAILED\n'
            'again = random.Random(1); again.random()\n'
            'assert random.random() != again.random(), "the seed of the run is left in the module"\n'
            'print("reseeded")\n')
        done = subprocess.run([sys.executable, '-c', script, GUARD_FILE], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn('reseeded', done.stdout)

    def test_the_budgets_include_their_limits(self):
        self.patch(GUARD, '_FILES', 6)
        self.patch(GUARD, '_BYTES', 300)
        os.mkdir('sub')
        for name in ('a.bin', 'b.bin', 'sub/c.bin', 'sub/d.bin', 'e.bin'):    # 5 files and 1 folder: 6 entries
            with open(name, 'wb') as handle:
                handle.write(b'x' * 60)                                       # 300 bytes
        run('open("a.bin", "wb").write(b"changed")')
        self.assertEqual(open('a.bin', 'rb').read(), b'x' * 60)
        self.assertEqual(GUARD.SKIPPED, [])
        open('f.bin', 'wb').write(b'y')                                       # a 7th entry, 301 bytes
        run('open("a.bin", "wb").write(b"changed")')
        self.assertEqual(open('a.bin', 'rb').read(), b'changed')
        self.assertEqual(len(GUARD.SKIPPED), 1, GUARD.SKIPPED)

    def test_a_file_rewritten_with_the_same_size_is_read_again(self):
        reads = []
        original = GUARD._read
        self.patch(GUARD, '_read', lambda path: reads.append(os.path.basename(path)) or original(path))
        with open('same.txt', 'w') as handle:
            handle.write('aaaa')
        GUARD.restore(GUARD.snapshot(True))
        del reads[:]
        with open('same.txt', 'w') as handle:
            handle.write('bbbb')                                              # the page changed it: same size
        os.utime('same.txt', ns=(1_600_000_000_000_000_000,) * 2)
        state = GUARD.snapshot(True)
        self.assertEqual(reads, ['same.txt'])
        run('open("same.txt", "w").write("cccc")')
        GUARD.restore(state)
        self.assertEqual(open('same.txt').read(), 'bbbb')
        # Another size with the modification time kept: read again as well.
        stamp = os.stat('same.txt').st_mtime_ns
        del reads[:]
        with open('same.txt', 'w') as handle:
            handle.write('longer than before')
        os.utime('same.txt', ns=(stamp, stamp))
        GUARD.snapshot(True)
        self.assertEqual(reads, ['same.txt'])

    def test_the_record_of_a_run_survives_a_checker_call(self):
        self.patch(GUARD, '_ITEMS', [(name, (lambda state: 1 / 0) if name == 'argv' else take, put) for name, take, put in GUARD._ITEMS])
        run('pass')
        failed = list(GUARD.FAILED)
        self.assertEqual(len(failed), 1, failed)
        GUARD.restore(GUARD.snapshot())          # what a checker call does
        self.assertEqual(GUARD.FAILED, failed)
        self.assertEqual(GUARD.SKIPPED, [])

    def test_a_prefix_that_is_the_root_does_not_protect_everything(self):
        # Pyodide's sys.prefix is "/": the learner's helper.py is still the learner's.
        with open('helper.py', 'w') as handle:
            handle.write('VALUE = 1\n')
        saved = sys.prefix, sys.base_prefix, sys.exec_prefix
        self.addCleanup(lambda: [setattr(sys, 'prefix', saved[0]), setattr(sys, 'base_prefix', saved[1]), setattr(sys, 'exec_prefix', saved[2])])
        sys.prefix = sys.base_prefix = sys.exec_prefix = '/'
        state = GUARD.snapshot(True)
        exec('import helper', {})
        GUARD.restore(state)
        self.assertNotIn('helper', sys.modules)

    def test_the_working_folder_below_a_path_entry_is_not_protected_by_it(self):
        # sys.path holds a folder above the working folder (here the temporary folder's parent): the modules of the
        # working folder are still the learner's.
        with open('helper.py', 'w') as handle:
            handle.write('VALUE = 1\n')
        parent = os.path.dirname(os.path.abspath('.'))
        sys.path.insert(0, parent)
        self.addCleanup(lambda: sys.path.remove(parent))
        run('import helper')
        self.assertNotIn('helper', sys.modules)

    def test_the_root_is_not_scanned_and_nothing_made_by_hand_is_dropped_there(self):
        scanned = []
        original = GUARD._scan
        self.patch(GUARD, '_scan', lambda root, limit=None: scanned.append(root) or original(root, limit))
        os.chdir('/')
        self.addCleanup(lambda: [sys.modules.pop(k, None) for k in ('made_by_hand_at_root', '_ctm_made_at_root')])
        run('import sys, types\nsys.modules["made_by_hand_at_root"] = types.ModuleType("made_by_hand_at_root")')
        self.assertIn('made_by_hand_at_root', sys.modules)
        self.assertNotIn('/', scanned)
        self.assertTrue(any(text.startswith('files:') and 'working folder' in text for text in GUARD.SKIPPED), GUARD.SKIPPED)

    def test_a_module_from_a_folder_that_is_neither_the_working_folder_nor_protected_stays(self):
        elsewhere = tempfile.TemporaryDirectory()
        self.addCleanup(elsewhere.cleanup)
        with open(os.path.join(elsewhere.name, 'elsewhere_module.py'), 'w') as handle:
            handle.write('VALUE = 1\n')
        self.addCleanup(lambda: sys.modules.pop('elsewhere_module', None))
        run('import sys\nsys.path.append(%r)\nimport elsewhere_module' % elsewhere.name)
        self.assertIn('elsewhere_module', sys.modules)

    def test_ctm_modules_made_during_a_run_stay(self):
        self.addCleanup(lambda: sys.modules.pop('_ctm_new_component', None))
        run('import sys, types\nsys.modules["_ctm_new_component"] = types.ModuleType("_ctm_new_component")')
        self.assertIn('_ctm_new_component', sys.modules)

    def test_core_recursion_path_and_ctm_modules(self):
        limit, path = sys.getrecursionlimit(), list(sys.path)
        owned = types.ModuleType('ctm_checkers')
        sys.modules['ctm_checkers'] = owned
        self.addCleanup(lambda: sys.modules.pop('ctm_checkers', None))
        run('import sys\nsys.setrecursionlimit(77)\nsys.path.insert(0, "/nonexistent")\ndel sys.modules["ctm_checkers"]')
        self.assertEqual(sys.getrecursionlimit(), limit)
        self.assertEqual(sys.path, path)
        self.assertIs(sys.modules.get('ctm_checkers'), owned)

    def test_argv_changed_in_place(self):
        argv = list(sys.argv)
        run('import sys\nsys.argv.append("--flag")')
        self.assertEqual(sys.argv, argv)

    def test_an_empty_folder_the_page_provided_comes_back(self):
        os.mkdir('empty_folder')
        run('import os\nos.rmdir("empty_folder")')
        self.assertTrue(os.path.isdir('empty_folder'))

    @unittest.skipUnless(hasattr(os, 'symlink'), 'no symlinks')
    def test_a_symbolic_link_is_not_read_through_and_not_written_back(self):
        open('target.txt', 'w').write('t')
        os.symlink('target.txt', 'link.txt')
        run('import os\nos.remove("link.txt")')
        self.assertFalse(os.path.lexists('link.txt'), 'links are not kept (documented), and never written back as copies')
        os.symlink('target.txt', 'link2.txt')
        run('import os\nos.symlink("target.txt", "newlink.txt")')
        self.assertFalse(os.path.lexists('newlink.txt'), 'a link the run made is removed')

    def test_a_file_above_the_per_file_limit_is_not_kept(self):
        self.patch(GUARD, '_FILE_BYTES', 10)
        open('small.txt', 'w').write('s' * 10)
        open('large.txt', 'w').write('l' * 11)
        run('open("small.txt", "w").write("changed")\nopen("large.txt", "w").write("changed")')
        self.assertEqual(open('small.txt').read(), 's' * 10)
        self.assertEqual(open('large.txt').read(), 'changed', 'not kept, so not restored (documented)')
        self.assertTrue(all(not path.endswith('large.txt') for path in GUARD._CACHE))

    def test_unchanged_files_are_not_written_and_removed_files_leave_the_cache(self):
        written = []
        original = GUARD._write
        self.patch(GUARD, '_write', lambda path, old: written.append(path) or original(path, old))
        open('keep.txt', 'w').write('k')
        open('gone.txt', 'w').write('g')
        GUARD.restore(GUARD.snapshot(True))
        self.assertEqual(written, [])
        self.assertTrue(any(path.endswith('gone.txt') for path in GUARD._CACHE))
        os.remove('gone.txt')
        GUARD.restore(GUARD.snapshot(True))
        self.assertFalse(any(path.endswith('gone.txt') for path in GUARD._CACHE))
        self.assertEqual(written, [])

    def patch(self, target, name, value):
        original = getattr(target, name)
        setattr(target, name, value)
        self.addCleanup(lambda: setattr(target, name, original))


if __name__ == '__main__':
    unittest.main()
