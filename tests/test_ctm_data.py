"""Run after pip install '.[plot]' with python -m unittest discover -s tests."""
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np

from ctm_data import recording, RecordingError


class Measurements(unittest.TestCase):
    def read(self, text):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "trace.csv"
            path.write_bytes(text if isinstance(text, bytes) else text.encode())
            return recording(path)

    def test_snapshots(self):
        run = self.read(
            "elapsed_ms,event,event_seq,Height_m,_temp,v_Test,v_x\n"
            "2,7,01,,,0,\n"
            "8,0,0,1.25,-1E+1,0,0.375\n"
            "8,8,2,,,1,\n"
            "8,8,3,,,1,3\n"
            "77,0,0,9,4,0,-2.5\n"
            "120,3,4,,,2,0\n"
        )
        self.assertEqual(run.channels, ("Height_m", "_temp"))
        self.assertEqual(run.states, ("v_Test", "v_x"))
        np.testing.assert_equal(run.time, [.008, .077])
        np.testing.assert_equal(run["_temp"], [-10, 4])
        np.testing.assert_equal(run["v_x"], [.375, -2.5])
        np.testing.assert_equal(run.events.time, [.002, .008, .008, .120])
        np.testing.assert_equal(run.events.code, [7, 8, 8, 3])
        np.testing.assert_equal(run.events.sequence, [1, 2, 3, 4])
        np.testing.assert_equal(run.events["v_x"], [np.nan, np.nan, 3, 0])
        self.assertIn("median 69", run.summary())
        self.assertIn("4 events", run.summary())

    def test_portable_and_boundaries(self):
        run = self.read("\ufeffelapsed_ms,Flux,v_a\r\n" + "0"*5000 + "2147483647,-12.3e-4,")
        self.assertEqual(len(run), 1)
        self.assertEqual(len(run.events), 0)
        self.assertEqual(run.events["v_a"].size, 0)
        self.assertEqual(run.elapsed_ms[0], 2147483647)
        self.assertTrue(np.issubdtype(run.elapsed_ms.dtype, np.integer))
        self.assertTrue(np.isnan(run["v_a"][0]))
        self.assertEqual(run["Flux"][0], -.00123)
        self.assertIn("no intervals", run.summary())

    def test_rejections(self):
        for text in ("", "elapsed_ms", "elapsed_ms,v_a", "elapsed_ms,2m", "elapsed_ms,P,P",
                     "elapsed_ms,ø", "elapsed_ms,foo,v_", "elapsed_ms,x,v_1",
                     "elapsed_ms,v_b,x", "elapsed_ms,x,event,event_seq", "elapsed_ms,event_seq,x"):
            with self.subTest(text=text), self.assertRaisesRegex(RecordingError, "Line 1"):
                self.read(text)
        for row in ("", "2,1,2", "0", "2,", "0, 1", "٠,3", "1.0,2", "1,2\r",
                    "2,NaN", "2,1e999", "1,1.", "3,+2", "2,٣", '2,"1"', "-2,4",
                    "2147483648,5", "0,4\n\n", "7,2\n7,4", "8,2\n6,4"):
            with self.subTest(row=row), self.assertRaises(RecordingError):
                self.read("elapsed_ms,T\n" + row + "\n" if not row else "elapsed_ms,T\n" + row)
        with self.assertRaisesRegex(RecordingError, "Line 2.*UTF-8"):
            self.read(b"elapsed_ms,t\n2,\xff")
        for rows in ("1,0,1,2,", "5,8,1,,", "4,0,0,2,\n5,1,1,2,", "3,0,0,2,\n3,2,2,,",
                     "3,0,0,2,0\n4,1,1,,", "5,1,1,,2\n6,0,0,2,", "2,5,1,,\n2,0,0,3,",
                     "1,0,0,2,\n2,2147483648,1,,", "1,0,0,2,\n2,4,-1,,"):
            with self.subTest(rows=rows), self.assertRaises(RecordingError):
                self.read("elapsed_ms,event,event_seq,M,v_a\n" + rows)

    def test_plot(self):
        import matplotlib.pyplot as plt
        run = self.read("elapsed_ms,event,event_seq,X,Y\n3,0,0,2,9\n16,3,1,,\n27,0,0,4,6")
        ax = run.plot("Y", markers=True)
        self.addCleanup(plt.close, ax.figure)
        np.testing.assert_equal(ax.lines[0].get_xdata(), [.003, .027])
        np.testing.assert_equal(ax.lines[0].get_ydata(), [9, 6])
        np.testing.assert_equal(ax.lines[1].get_xdata(), [.016, .016])

    def test_no_plot_dependency_on_import(self):
        subprocess.run([sys.executable, "-c", "import sys, ctm_data; assert 'matplotlib' not in sys.modules"], check=True)
