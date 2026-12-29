# Reading measurements in Python

Use the same reader in Python 3.9+, Jupyter and a CTM Python cell.
For local use run this in a checkout of ctm-libs, in the environment
used by your notebook kernel.

```sh
python -m pip install '.[plot]'
python -m unittest discover -s tests -p test_ctm_data.py
```

For numbers alone install `.` without the plot extra. The import is
`ctm_data`. The separately distributed `ctm` package is unrelated.

```python
from ctm_data import recording

run = recording("trial.csv")
print(run.summary())
print(run.channels, run.states)
t = run.time
x = run["height_cm"]
ax = run.plot("height_cm", markers=True)
```

For a script, finish with `import matplotlib.pyplot as plt` and
`plt.show()`. In a notebook, the last figure displays inline with the
usual Matplotlib backend. Use `run.plot()` for every measurement or
pass names as separate arguments. Put a second run on the same axes
when its units and time origin are comparable.

```python
other = recording("repeat.csv")
ax.plot(other.time, other["height_cm"], ".--", label="repeat")
ax.legend()
```

## Which readings count?

The dots are measurements at their actual times. A longer segment can
mean a sampling gap. No tick period is assumed. The summary reports the
sample range, counts, event range and observed intervals in milliseconds.
A single sample has no interval.

```python
import numpy as np

window = (t >= 0.1) & (t < 0.8)
phase = run["v_phase"]
print(x[window & (phase == 1)])
print(t[np.isnan(phase)])  # state still unknown
if len(run) >= 2:
    speed_cm_s = np.diff(x) / np.diff(t)
```

`elapsed_ms` holds integer milliseconds and `time` holds seconds.
`channels` and `states` preserve spelling and column order. Measurements
and states are NumPy arrays of floats in the original units. Each missing
state is NaN, distinct from a recorded zero.

Each dotted line marks a time. Read every marker in order, including
repeated codes and simultaneous markers, from the separate event table.

```python
e = run.events
for i in range(len(e)):
    print(e.sequence[i], e.code[i], e.elapsed_ms[i], e["v_phase"][i])
```

An event can precede the first sample or follow the last. Its state may
differ from a sample at the same millisecond. The experiment defines
the meaning of each event code.

## File format

Measurement CSV 0.1 has a header starting with `elapsed_ms`, optionally
`event,event_seq`, one or more numeric channels and optional `v_` state
columns last. Use unique ASCII identifiers and a decimal point. Supply
every measurement on sample rows. On marker rows leave measurements
empty, use a positive code and count events from 1. On samples both
control values are 0. Rows follow time order with at most one sample per
millisecond, before any markers at that time. A state is required at all
times strictly after its first assignment.

Use UTF-8, commas and LF or CRLF. A leading BOM and an unterminated
last line are accepted. Remove blank lines, quotes and spaces.
Catch `ctm_data.RecordingError` for invalid contents. Its `line` and
`field` help locate a problem. A missing path raises `FileNotFoundError`.
A valid file cannot tell you whether the recording was interrupted.
