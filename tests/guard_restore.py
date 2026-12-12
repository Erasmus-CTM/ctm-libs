"""What the runtime's guard (_ctm_guard, runtime/pyodide-runtime.js GUARD_PY) puts back after a run of
learner code: one test per effect that ordinary code has on the interpreter. Run by
tests/guard-restore.test.cjs with the guard's source as the argument; the guard needs no Pyodide.

The guard is no security boundary (docs/api.md): these are the accidents of normal work."""
import builtins
import importlib
import io
import logging
import os
import random
import sys
import tempfile
import types
import unittest
import warnings

GUARD_FILE = sys.argv.pop(1)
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

    def test_random_state(self):
        random.seed(5)
        before = random.getstate()
        run('import random\nrandom.seed(1)\nrandom.random()')
        self.assertEqual(random.getstate(), before)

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
        # A restore step that raises (here: argv replaced by something unusable) does not stop the rest.
        before = os.getcwd()
        random.seed(3)
        state = random.getstate()
        run('import sys, random, os\nsys.argv = 7\nrandom.seed(1)\nopen("x.txt", "w").write("1")')
        self.assertEqual(random.getstate(), state)
        self.assertEqual(os.listdir('.'), [])

    def test_a_folder_with_thousands_of_files_is_restored_too(self):
        for i in range(2105):
            open('f%d.txt' % i, 'w').close()
        run('open("late.txt", "w").write("1")')
        self.assertEqual(len(os.listdir('.')), 2105)   # the first 2000 are kept with their bytes; the rest by name


if __name__ == '__main__':
    unittest.main()
