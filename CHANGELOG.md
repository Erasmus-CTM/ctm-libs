# Changes

## Unreleased

- The two reading modes now share a compact control. At the top of a lesson it sits next to Python's status when available. Screen readers still announce mode changes.

- The input help now shows `e`, `e^x` and `i` next to the existing mathematical spellings in English, German and Norwegian. The obsolete Euler hint is gone.

- Printing a sorting exercise hides its interactive controls.
- Saved marks survive changes to presentation and storage. The grader fingerprint follows the installed checks and runtimes.

- Printed files read the project and page settings, including `strict`. Teacher-only feedback criteria are omitted when the output has no JavaScript. The task and student starter text remain visible.
- The reasoning editor and reveal titles follow the page colours, and Check buttons use a darker theme shade. Mouse clicks place steps in drag-and-drop exercises, with keyboard instructions still visible.
- German controls use the informal form of address. Saved-answer exports use Norwegian date formatting on Nynorsk pages. Exercises sharing a label both show that saving is off.
- Single-file documents with local assets only warn about remote MathJax when the page contains a formula.

- **A deck no longer gets an empty slide after its title slide.** Every reveal.js deck with a saved exercise had one: the hidden bar for saved answers was the first block of the page, and Pandoc makes a slide of whatever stands above the first heading. The bar now waits in a `<template>` at the end of the page until the script moves it into Settings. On slides and dashboards it stands behind the content, together with the other data for the scripts, such as the list of Python packages: a hidden last slide no longer takes them away, and a dashboard gives them no place in its grid. For the same reason the site search and listing pages described a page with exercises as "Your answers are saved only in this browser."; they now show the first words of the page. The switch between lecture and reading had a slide of its own as well. In a deck it now stands on the first slide that is not hidden, below the heading, also when the deck starts with conditional content; `::: {.modes}` still puts it elsewhere, and `ctm-assessment: modes: false` leaves it out. (`tests/save-bar-render.test.cjs`, `tests/settings-dom.test.cjs`)

- **A slide with an exercise scrolls when the exercise is taller than the slide.** Before, its buttons could lie below the edge of the screen, where neither the mouse nor a finger reached them. This holds for every component, for Python cells and for writing tasks. The slide goes down to the edge of the window first, and reveal.js places it again when an exercise grows, for example with an explanation. The settings button now lies on the deck instead of pushing it down, so on a phone held sideways the end of a slide is no longer below the screen. In a deck with a logo the slide number stands below that button. The only picture of a slide keeps at least a fifth of its height, where reveal.js left it no room beside a long exercise. In a dark deck the line about saved answers is readable now. Tests: `tests/choice-exercise.browser.cjs` in ctm-assessment, `tests/layout.test.cjs`.

- **Exercises on slides can be used with the keyboard.** Space on a button of an exercise, or on the settings button, went to the next slide instead of pressing the button. The keys that move a step of a drag-and-drop exercise, those in the settings dialog and those that scroll a request to copy moved the slides as well. The arrow keys still move the slides after a click on a button. Test: `tests/layout.test.cjs`.

- **Speaker notes no longer reach AI feedback.** On reveal.js slides, a `::: {.notes}` block, or notes between `<aside class="notes">` and `</aside>`, above an exercise was sent to the AI as part of the lesson, and stood in the request that students copy. It can hold the answer. Test: `tests/context-render.test.cjs`.

- **A shared note on one slide reaches the exercises on the others.** `context="rule"` sent nothing when the block `#rule` stood on another slide, because reveal.js hides every slide but the one on the screen. What its author hid there stays out, and so do fragments that are still to come. Test: `tests/dom.test.cjs`.

- **Formulas on reveal.js slides are typeset again, with the same MathJax as on pages.** On a deck that lists ctm-libs, every formula stayed on the slide as its TeX source. Quarto starts MathJax 2 on slides through a plugin of reveal.js, and a page setting of ctm-libs switched that off without loading anything in its place. Slides now load the pinned MathJax 3 of the pages, or its local copy with `assets: local`, and an exercise on a slide typesets its own formulas with it. A MathJax 3 address in `html-math-method: url` is kept. Quarto's own MathJax 2 address and one that ends in `MathJax.js` are replaced, because only the plugin could start them; a MathJax 2 on the course's own server with `?config=…` is kept. MathJax 3 does not read settings in a `text/x-mathjax-config` script; write `window.MathJax = {tex: {macros: {…}}}`. With `embed-resources: true` Quarto loads its own MathJax from the web, on pages and on slides. When `assets: local` is set as well, the build now says so: add `self-contained-math: true` to carry MathJax in the file. KaTeX on slides was not affected. Test: `tests/slides-math-render.test.cjs`.

- **ctm-libs supports multiple choice questions.** They are the new component choice-exercise, which is part of CTM Assessment. ctm-libs brings what the component needs: a settings section `choice-exercise:` with the shared `lang` and `save`, its texts in English, German, Bokmål and Nynorsk, and a place in quizzes and in the progress panels. Its questions are checked at once, so `stop-after` is no key of that section and warns there. AI feedback on a choice has its own policy of four steps, written for answers that are right, wrong or not checked yet. The first three ask, name the idea that decides the question and describe a test, in at most 120 words. Only the last one may say which answer is correct, in at most 200 words. Checking an answer does not start the hints again (`reset-on-run: false` in this policy; a course can set `true` in its own). For components, `AIFeedback.attach` takes two new options: `maxHintLevel` holds the hints at a level, and `afterFeedback` runs once a reply or a request to copy is on the page. `cancel` and `reset` take `keepOutput`, and `flush` of a saved answer takes the `result` that the page still shows (`docs/store.md`). With them a reply that the student is reading stays, and the component gives the solution only after a hint about the same answer, or once the answer is right. The options, notes and answers of a question are never sent as context for another exercise. `ai-feedback: policy:` accepts `choice-exercise` as an integration name. `ctm.api` is now 6 (`docs/api.md`, "Interface levels"). Nothing changes on pages without multiple choice questions. Tests: `tests/choice-exercise.test.cjs`, `tests/choice-exercise-render.test.cjs`, `tests/feedback-attach.test.cjs`.

- **The request to copy can be read on dark pages, and the AI feedback panel works better with the keyboard**, in every component. The box with the request to copy and the shared context boxes (`.ai-feedback-context` and its aliases, `.feedback-source`) had a light background on every page, so the light text of a dark page could hardly be read in them. Their tint now lets the page's own background through. The Tab key reaches the request to copy, and the arrow keys scroll it. After a request the keyboard focus goes back to the **Feedback** button, which had lost it while the student waited. This happens only when the student pressed the button with a key and has not moved on to something else. A held Enter key asks once. The settings button and the notices in the panel take part of the page's text colour, so they can also be read on a dark page. Test: `tests/feedback-attach.test.cjs`.

- Question numbers start grey and turn red for zero credit, yellow for partial credit and green for full credit. The darker yellow band and a dark line at the side show the fraction earned. The numbers wrap to fit the available width. A tick marks a complete answer. Edited answers waiting for grading and outdated scores stay grey.

- Pages already using the supplied KaTeX renderer use it again for feedback, saving a second download.

- Formulas in feedback now display on online and offline pages. The browser verifies the online renderer before using it. Quarto pages use fixed versions of KaTeX and MathJax, with local files for offline courses.
- A page that changes feedback settings keeps the Python download address chosen for the course in its script policy.

- **A Content Security Policy for course sites, off by default.** Hosts such as GitHub Pages cannot send a Content Security Policy with a page. With `ctm-assessment: csp: true`, every HTML page carries one in its head, as a `<meta http-equiv="Content-Security-Policy">` tag: plugins (`<object>`) are off, `<base>` and form targets stay on the site, and scripts and workers load only from the site, from `blob:` and `data:` addresses, and from the addresses of CTM's browser libraries (`assets.json` and Pyodide; none with `assets: local`), of the page's MathJax or KaTeX, and of `pyodide: base-url` and the `jsxgraph:` script URLs (`src_jxg`, `src_mjx`, `src_mjx_preload`). Inline scripts and `eval` stay allowed, because Quarto, the components and Pyodide need them, and the page may still send requests to any address, so students can use the AI provider they choose. A site that loads other scripts from the internet, such as web analytics, should leave it off. `docs/reference.md` ("Content Security Policy") gives the policy. `ctm.assets.origins()` returns the libraries' origins for components (interface level 5). Test: `tests/csp-render.test.cjs`.

- **The example source panel shows backslashes in a block's options as the author wrote them.** Under an example, `_filters/example-source.lua` shows the opening line of a `{.math-exercise}`, `{.py-exercise}` or `{.jsxgraph}` block, rebuilt from the block's options. A backslash in an option value, such as `label="\\alpha"` or a Windows path, was shown without the backslash that escapes it, and a value that ended in a backslash, such as `path="C:\\dir\\"`, broke the shown line. A backslash is now shown escaped like a double quote, so the line reads as written and can be copied back into a page. Test: `tests/example-source-render.test.cjs`.

- **Unknown keys under `py-exercise:`, `stack:` and `pyodide:` can warn, and stop a strict build.** A misspelt setting such as `pyodide: {feedbak: true}` was ignored without a word, also under `ctm-assessment: strict: true`. A component can now name the keys it reads in its own section with `ctm.settings.declare(section, keys)` (Lua; `stop-after`, `lang` and `save` are always known). Every other key written under that section, at any level, then warns once with the file it is in and the known keys, for example "pyodide: unknown option feedbak (_quarto.yml) is ignored. Known options: ...", and a strict build stops. Nothing changes for a section until its component declares its keys, so py-exercise, ctm-stack and pyodide-interaktiv each decide when to start checking, and pyodide-interaktiv can keep accepting options that older projects still carry. For this the settings reader also reports every key written under each section (`keys` in its output). `ctm.api` is now 5: this level also covers `AIFeedback.errorText`, `CTMWorker.start`'s `signal`, `CTMCheckersStack.blobURL` and `fileURL`, `MathExerciseRuntime.whenCheckers()`, the maths texts `hintEulerE`, `hintMissingTimes` and `resForbiddenCall`, and the py-exercise texts `msgCheckValue`, `msgCheckNone` and `msgCheckShape` (`docs/api.md`, "Interface levels"). Test: `tests/strict-render.test.cjs`.

- **`docs/api.md` says what each interface level offers** (for component maintainers; no change to a page). A new table, "Interface levels", names for each level of `ctm.api`, from 1 to the current 5, the interfaces a component can rely on and the CTM Assessment release that brought them. A component asks for the level of the newest interface it uses (`{api = n}`), so that an older ctm-libs stops the render with the update command instead of failing on a missing function. It replaces the sentence that still called the level 2. Test: `tests/api-level.test.cjs` (the levels run without a gap, and the last row is `ctm.api`).

- **The reference's settings table names every setting** (documentation only, no change to the code). `docs/reference.md` now lists `save`, `progress`, `storage-key`, `export`, `assets` and `variants` under `ctm-assessment`, and `similar`, `generator-model`, `without-ai` and `generation-policy` under `ai-feedback`; the component rows name the shared `save` too, and ctm-stack's `stack` section has its own row. A test fails when `options.yml` declares a setting of these two sections that the table does not name: `tests/test_options.py`.

- **Pages with STACK questions download the 0.5 MB STACK engine of ctm-checkers once**, also from a server that forbids caching (`Cache-Control: no-store`). Before, the page downloaded `ctm-checkers-stack.js`, and each worker that checks a card or an argument downloaded it again. The page now downloads it once, checks that it is the engine `checkers.json` names (its wheel's SHA-256), and runs it from a `blob:` URL that workers can load without a download: `CTMCheckersStack.blobURL`, and `CTMCheckersStack.scriptURL`, which names the same URL. `CTMCheckersStack.fileURL` keeps the file's own URL, for a worker that cannot load the `blob:` URL. If the download or the check fails, or the site's Content Security Policy does not allow `blob:` scripts, the engine runs from its own URL as before (under such a policy the page downloads it twice, as it cannot read the policy beforehand). The engine now runs after the page's own scripts; scripts that components load later with `MathExerciseRuntime.loadScript`, such as ctm-stack's backends, wait for it, and a component that reads the engine as the page starts waits with `MathExerciseRuntime.whenCheckers()`, which resolves once the engine has run or failed, whatever the order of the page's filters. In the page, the engine's tag is a data block (`type="application/x-ctm-payload;global=CTMCheckersStack;sha256=…"`, which `embed-resources` keeps) followed by `runtime/checkers-loader.js` (HTML dependency `ctm-checkers-loader`). Tests: `tests/checkers-loader.test.cjs`, `tests/checkers-render.test.cjs`, `tests/browser/checkers-blob.mjs`.

- A Python worker that a component no longer needs can be stopped while it is still loading, so a page does not keep an unused copy of Python busy in the background (for example the spare maths grader that is released after 30 seconds or when the student leaves the page). `CTMWorker.start` accepts `signal`, an `AbortSignal`: when it aborts, the worker is terminated at once and the start rejects with an error named `AbortError`. The Python files downloaded so far stay for the next start. Without a signal nothing changes. `CTMWorker.page` ignores `signal`, because every component on the page shares its worker. Test: `tests/worker-abort.test.cjs`.

- Three new texts in the `math-exercise` catalogue (English, German, Bokmål; Nynorsk pages use the Bokmål texts, as for the rest of this catalogue). Beside a wrong answer: "Write Euler's number as E or exp(…). A lone e is read as a variable." (`hintEulerE`) and "Put * between factors. xsin is read as one variable, for example write x*sin(x)." (`hintMissingTimes`, with the name the student wrote). For an answer that still contains a calculation the teacher wants the student to carry out: "Carry out diff yourself. The answer should not contain diff(…)." (`resForbiddenCall`). math-exercise shows them once its checker reports these cases. Test: `tests/math-hint-texts.test.cjs`.

- Other components can now show the feedback panel's translated message when a provider's reply breaks off, takes too long or is too long: `AIFeedback.errorText(error, language)` returns it, in the page's language unless another is given. **Fetch models** in the feedback settings reports a refused request in the page's language with the provider's status code, instead of the English "API 401". Test: `tests/feedback-locale.test.cjs`.

- AI feedback stays as written when a page's own script later asks MathJax to typeset the whole page. MathJax now skips the feedback panel, its replies, error messages and correction notes (classes `tex2jax_ignore` and `mathjax_ignore`), so TeX in a reply stays readable text or KaTeX maths and can never become a link. Test: `tests/dom.test.cjs`.

- **The drag-and-drop input loads on pages that also have a Python editor.** Before, the code editor's module loader took Sortable.js, and the page said that the input could not be loaded. `scripts/vendor-sortable.cjs` now wraps the vendored, unchanged Sortable.js so that it always sets `window.Sortable`, whatever module loader the page has. Tests: `tests/parsons-input.test.cjs`, `tests/browser/parsons.mjs`.

- Three new texts in the `py-exercise` catalogue (English, German, Bokmål; Nynorsk pages use the Bokmål texts) for a failed `check()` test case that has no hint of its own: "`{call}` should give {expected}, but gave {got}." (`msgCheckValue`), "`{call}` gave nothing. Is a `return` missing?" (`msgCheckNone`) and "`{call}` should give a result of size {expected}, but its size is {got}." (`msgCheckShape`). py-exercise fills in the placeholders, `{expected}` and `{got}` in the last text with a size such as 5 or 2×3, and shows the texts once it offers `check()`. Test: `tests/py-check-texts.test.cjs`.

- Jupyter downloads keep lesson tables and printed examples alongside the explanations. Printed examples remain reading material when students run the notebook. Tables distinguish absolute values from norms and keep data under the correct headings when cells span several rows or columns.

- Feedback settings use the current site’s saved configuration. The dialog no longer reads or offers to import old settings from math-exercise, Pyodide or ai-feedback.

- If Python cannot download a package, the student can try again without receiving a zero. A retry can replace a broken startup file. Successful checks keep using downloaded files.
- Feedback excludes nested solutions and ignored terms. A heading inside another named note stays with its note.
- Exports use the latest edits. Notebook cells in ordinary collapsible tips can be included. Manual code changes remain marked as unsaved until saved.

- Page settings retain project defaults from metadata files and HTML format settings. Feedback on handwritten work can use the question explicitly named by the author.
- A matrix cell announces its position once and then its result. Unknown names under `math-exercise:` now produce a warning, or an error when strict checks are enabled.

- On pages with Python, **Export my answers** can download a Jupyter notebook with setup cells, lesson text, current code and links to the exercises.

- Stop can restart a notebook when an interrupted cell leaves tasks behind. The package recovery message stays separate from the status of a run.
- **Forget saved key** removes the Feedback key. When switching API addresses, enter a key for the new service. Activities can request feedback without receiving the key in their settings.
- Shared notes leave out worked solutions and code blocks. Progress stays accessible when zooming. Saving warnings and export previews follow changes to stored work.
- The installation guide and the message for older Feedback projects now point to the notebook on `release/1.10`.
- Maths and STACK share the translated **Try another version** action below the question.

- Standalone filters on the same page now keep one complete list of exercises. Reloading preserves saved answers for exercises added by later filters.
- A notebook beside a STACK card can share downloaded Python files with the card while retaining its own interpreter.


- The notebook no longer downloads packages needed only by separate Python or maths exercises. Shared imports and notebook imports still load normally.

- **Repeated exercise checks reuse the downloaded Python files on the same page.** Graders still start with independent Python state. A notebook beside the exercises can use the same immutable files. A failed download can be retried. Sites with a Content Security Policy need to allow blob workers and module scripts for this mode.
- **A saved mark from an earlier grader is shown as outdated.** Students keep their answers and selected variants. Check again to count the mark towards progress. Practice cards keep their answers and drop the old verdict. The page compares installed code, so even a change to a shared message can require a new check.
- **A matrix cell is named "A, row 1, column 2", from one template, and the new matrix texts are translated.** The cell's accessible name used to read "A, Rows 1, Columns 2", built from the two size-control words. `MatrixInput` now takes one optional label, `matrixCell` (`{name}, row {row}, column {column}`; a text or a catalogue message), and the `math-exercise` and `ctm-stack` catalogues use the same key. In `math-exercise` it replaces `dynamicMatCell`, which stays as an alias of it.
  The nine texts of the status markers (`matrixRow`, `matrixColumn`, `matrixCellStatus`, `statusCorrect`, `statusDependent`, `statusPartial`, `statusIncorrect`, `statusInvalid`, `statusError`) are now in the `math-exercise` catalogue (English, German, Bokmål) and the `ctm-stack` catalogue (all six languages). The `matrixCell` text of `ctm-stack` no longer says "Rows" and "Columns" in English. A caller that passed only `matrixRows` and `matrixColumns` to get a translated cell name must now pass `matrixCell`.
  The tooltip of the py-exercise "Run checks" button names Ctrl+Enter (Cmd+Enter on a Mac) beside Shift+Enter, in English, German and Bokmål. Tests: `tests/matrix-labels.test.cjs`, `tests/locale.test.cjs`, `scripts/check-locales.py`.
- **The matrix status markers also work when the matrix is mounted inside another element.** The STACK card mounts the matrix on a span around it, and showing a check result there failed (the card stayed without a result). The legend is now placed next to the size controls wherever they are. A label passed as `undefined` (a missing translation) no longer replaces the English text. Tests: `tests/matrix-status.test.cjs`.
- **Two messages for an answer that is refused because it is not defined where the correct answer is, or the other way round** (`resDomainGap` and `resDomainExtra` in the math-exercise catalogue, en, de and nb). They name the point:
  "Your answer is not defined at x = 1, but the correct answer is." math-exercise shows them for its `check-domain` option. Test: `tests/domain-feedback-texts.test.cjs`.
- **A text for an exercise that cannot check an answer.** `errNotCheckable` in the `math-exercise` catalogue (English, German, Bokmål): "This exercise cannot check answers at this precision. Please tell your teacher." math-exercise shows it when the checker reports that the teacher's key cannot be read to the decimal places or figures asked for, so the student is not told to correct a correct input. Test: `scripts/check-locales.py`.
- **A matrix shows the status of each column and row without colour.** After a check, the shared matrix input puts a symbol under each
  column (or beside each row) whose status is known: a tick for correct, a cross for not correct, `≈` for dependent, a half circle for
  partly correct and `!` for an entry that cannot be read. A small legend under the matrix names the symbols in use, and a marker for the whole matrix appears only next to row or column markers. Each cell also points to a text description through `aria-describedby`, for
  example "Column 2: depends on the others", kept in a visually hidden element. The colours stay as an extra signal; the symbols have their
  own light background and dark text, so they read the same in the light and the dark theme. New optional labels (`matrixRow`,
  `matrixColumn`, `matrixCellStatus`, `statusCorrect`, `statusDependent`, `statusPartial`, `statusIncorrect`, `statusInvalid`, `statusError`) translate the texts;
  without them the English text is used. Tests: `tests/matrix-status.test.cjs`.
- **The settings table lists `policy` and `generation-policy` as a policy name or a mapping.** `options.yml` said `string`, but
  `read-settings.ts` also accepts a mapping from component (such as `math-exercise`) to policy name, with `default` for the rest. The type is
  now `json` for `policy`, `generation-policy` and the two old spellings, and the descriptions say so. The description of `lang` also says
  what happens without it (the page's language; a regional form such as de-CH uses de, nn uses nb where there is no Nynorsk text, and a language without a translation uses English). Test: `tests/test_options.py`.
- **Two short texts for announcing a check in math-exercise.** `resSummary` ("2 of 3 correct") and `resNotChecked` ("The answer could not be checked.") in the `math-exercise` catalogue (English, German, Bokmål). math-exercise speaks one such short result per check in a polite live region. Test: `scripts/check-locales.py`.
- **The READMEs link to the new documentation site, and a stale statement is fixed** (documentation only, no change to the code). The README and docs/README point to the new documentation (draft). `docs/api.md` names the `.zip` install command, which is the one the error message prints.
- **A third variants approval level, `agent`.** `ctm-assessment: variants: approval:` now accepts `agent` beside `required` (still the
  default, where only a person's decisions count) and `optional`. At `agent`, a decision by a person or by an AI agent counts. The
  setting is read and checked like the other two (a wrong value names all three in its error), and `options.yml` and
  `docs/student-variants.md` describe it. The `CTM_VARIANTS` environment override accepts `agent` too
  (`required`, `optional`, `agent` or `review`). `agent` takes effect once the component builds use a ctm-checkers with agent support;
  until then the page setting is accepted but the builds do not yet act on it. Test: `tests/variant-settings-render.test.cjs`.
- **`AIFeedback.configKey()` and `AIFeedback.capabilityKey()`** return the storage names under which the current page's site keeps its
  AI-feedback settings and its model-capability cache, so tests and integrations do not copy the naming scheme. Documented in
  `docs/api.md`. Test: `tests/feedback-site-settings.test.cjs`.
- **AI-feedback settings are kept per site.** The settings, the personal API key included, were stored under one fixed name
  (`ai-feedback-config-v1`), so every site on the same browser origin (another course, a preview of this one) read and could change
  them. They are now stored under a name that carries the course name (`ai-feedback-config-v2|<course>`): the author's
  `ctm-assessment: storage-key` when there is one (the name the saved answers use), else the site's root path (the one
  `<meta name="quarto:offset">` points to, or the page's folder for a single file). The cache of what a model supports is kept the
  same way (`ai-feedback-capabilities-v2|<course>`). All pages of one site share the settings; another site never uses them. Sites with the same `storage-key` (such as a preview built from the same source) share the
  settings, as they share saved answers. Browser storage belongs to the whole origin, so any page there can still read it; only a separate domain keeps it apart.
  **Migration:** the old record under `ai-feedback-config-v1` is not used any more, because it cannot be told which site saved it.
  The settings dialog offers it as one more explicit import (like the two older ones), so a learner can bring the key over in one
  click; otherwise the learner enters the settings once more. Until the learner imports it the old record stays unused on
  the device. Importing it and saving the dialog removes it (from the tab and from the device); an older ctm-libs on the same
  origin, which still uses that record, then finds none, and that course's learner enters the key there again. A save that did
  not import it leaves the record, so another site on the new version can still offer the import. The import button's label is
  translated (English, German, Bokmål, Nynorsk, Spanish). Saved answers and the other stored values were already kept per site
  (`ctm|1|<course>|...`) and are unchanged. The reading/lecture switch now takes its course name from `storage-key` too, as the
  saved answers do (it used the site root only); the switch carries it as `data-course`. Tests:
  `tests/feedback-site-settings.test.cjs`; `tests/feedback-storage-default.test.cjs` and `tests/dom.test.cjs` use the new name.
- **The install command that error messages print uses the `.zip`.** `quarto add .../ctm-assessment.tar.gz` fails on Windows (Quarto unpacks
  every downloaded archive as a ZIP there), so the messages of `ctm.checkers` and the AI feedback template now print `quarto add
  https://erasmus-ctm.github.io/ctm-assessment/ctm-assessment.zip`, the same files. Test: `tests/checkers-render.test.cjs`.
  The bootstrap (`bootstrap/ctm-bootstrap.lua`, which every component copies byte for byte) keeps the `.tar.gz` hint for now (the `.tar.gz` is still
  published); its hint moves to the `.zip` together with pyodide-interaktiv's copy later.
- **Unknown-option and loose-value warnings say what happens now.** They ended with "this becomes an error in CTM Assessment 1.0", a
  promise of a change that is not planned. An unknown `ai-feedback` or `ctm-assessment` option now warns "... is ignored. Known options: ...",
  and a loosely accepted value warns "...; using <default>.". Behaviour is unchanged. Tests: `tests/policy-keys-render.test.cjs`,
  `tests/settings-render.test.cjs`, `tests/settings-probe-render.test.cjs`.
- **The example-source panel shows a dot-form exercise as the author wrote it** (display only). `_filters/example-source.lua` already took a block with the class `math-exercise` or `py-exercise` but showed it as `{math-exercise}`; it now shows the whole opening line (`{.math-exercise}`, `{#q .py-exercise}`). `{pyodide-python}` and the older form are shown as before.
- **`ctm-assessment: strict: true` turns warnings into errors.** With it, every warning that a CTM filter raises through `quarto.log.warning`
  is still printed, and the render then stops after the last filter (`ctm-libs-end`) with one message that lists them all. Unknown keys are
  reported only under `ai-feedback:` and `ctm-assessment:`, so a misspelled key there cannot pass unnoticed; an unknown `#|` option of a
  component, or an unknown key under a component's own section, is reported only if that component warns about it. A warning that a filter
  writes straight to stderr is not covered. Use it in CI and for AI agents.
  It needs the package's filter list (`filters: [ctm-assessment]`) and stops with a clear message without it. Any level can set it (project, profile, folder or page). Tests: `tests/strict-render.test.cjs` (the unknown-option warnings
  stop the render and are all named; a page without warnings builds; a wrong value and a missing last filter are reported).
- **`options.yml` lists every `ai-feedback:` and `ctm-assessment:` setting** in one file next to the extension, with its type, allowed values,
  default, a one-sentence description and an example. The documentation tables are generated from it. `tests/test_options.py` compares it
  with the key lists of `read-settings.ts` and the `ctm.settings.*` calls of the Lua files in both directions, and with the allowed values and
  literal defaults of those calls, so a setting that is added, removed or changed without the file fails CI. No behaviour changes.

- **The AI feedback widget shows Nynorsk on Nynorsk pages.** `lang()` in `feedback/ai-feedback.js` mapped `nn` to `nb`, so a Nynorsk page got
  the Bokmål texts ("Innstillinger for KI") although the shared catalogue has Nynorsk ("KI-innstillingar"). The widget now takes its texts
  through the shared language chain (`CTMLocales.chain` when the page has `locales/ctm-locale.js`, the same chain otherwise: nn, nb, en; no is nb),
  key by key, so a key a language lacks comes from the next language of the chain. The "attach these images" line uses the same lookup.
  Test: `tests/feedback-locale.test.cjs` (nn page shows Nynorsk, nb and en pages unchanged, a key missing in nn falls back to nb and then en,
  with and without the shared resolver).
  The Nynorsk texts use "tilbydar" throughout, "byrj å skrive" (imperative) and "Bilete blir ikkje lagra i nettlesaren."; the check that maths feedback comes back in the page's script also covers `nn`.
- **Drag-and-drop input: the layout button cannot scroll out of view.** The input's box scrolled itself (`overflow: auto`), so when its
  content was taller than the box the "Switch layout" button and the keyboard help at its top scrolled away and only a sliver of the button
  showed. The box now grows with its content and does not scroll; only an author's fixed `height` or `aspectRatio` makes it a scrolling box
  (`data-sized="true"`), and then the toolbar sticks to its top. Tests: `tests/browser/parsons-toolbar.mjs` (every mode with typeset items,
  after placing and moving items to the bottom; a fixed-height box), `tests/parsons-input.test.cjs`. The existing browser test waits a frame
  after a resize before it looks for sideways page scroll (the narrow layout follows the resize one frame later). pyodide-interaktiv's


- **CI tests against the current `main` of ctm-checkers** (no behaviour change). `tests/pins.json` is removed: `test.yml` checks out ctm-checkers and the umbrella's
  `tools/ci/review-dependencies.py` at `main`, so a merge in ctm-checkers no longer needs a re-pin pull request here. A head commit's `CTM-Review-Refs` trailer
  still selects another ctm-checkers commit for a coordinated change. The run logs the resolved commits in its step summary. `tests/ci-follow-main.test.cjs` keeps this in step.
- **Notices** (no behaviour change). `_extensions/ctm-libs/NOTICE` lists every vendored or derived file the extension contains with its upstream
  file, copyright line, licence statement and pin (coi-serviceworker.js, Sortable.js, the packages bundled in `anthropic-sdk.js`, the assets that a
  build copies in). `_extensions/ctm-libs/LICENSES/` holds the licence texts that were missing: MIT for coi-serviceworker (Guido Zuidhof),
  Apache-2.0 for `@opentelemetry/api`, MIT for `standardwebhooks` and `@stablelib/base64`, the Unlicense for `fast-sha256`. Both are inside the
  extension folder, because `quarto add` copies only that folder and pyodide-interaktiv's generated copy is that folder (its sync carries them
  along). The root `NOTICE` points to them and lists the Monaco test fixture, which is not shipped. `tests/notices.test.cjs` keeps NOTICE and the
  texts in step and fails when a licence text lies outside the extension.
  Review fixes: the SDK bundle also holds the SDK's own copy of `qs` (BSD-3-Clause, "Copyright (c) 2014, Nathan LaFreniere and other
  contributors"), so its licence text is shipped (`LICENSES/anthropic-sdk-qs-BSD-3-Clause.txt`) and NOTICE lists it; the SDK's `LICENSE-MIT`
  (for versions before 1.0 and earlier contributions) is shipped as `LICENSES/anthropic-sdk-MIT.txt`. `_extensions/ctm-libs/LICENSE` is the
  AGPL-3.0-or-later text (the NOTICE of the extension used to point to the repository's file, which `quarto add` does not copy).
  The SDK bundle also holds the SDK's vendored partial-json-parser (npm 1.2.2: LICENSE is MIT, "Copyright (c) 2017 indgov"; its package.json says
  ISC) and its browser detection modified from JS-DevTools/host-environment (MIT, "Copyright (c) 2015 James Messinger"): both listed in NOTICE, texts in
  `LICENSES/anthropic-sdk-partial-json-parser-MIT.txt` and `anthropic-sdk-host-environment-MIT.txt`. The rest of the SDK's vendored code is types only, except two borrowed runtime pieces that NOTICE now names: the line decoder (`src/internal/decoders/line.ts`, a re-implementation of httpx's `LineDecoder`, BSD-3-Clause) and the ReadableStream polyfill of `shims.ts`/`stream-utils.ts` (from a comment in MattiasBuelens/web-streams-polyfill pull request 122); the SDK ships no separate notice for either.
  `checkRepeat` now says "a line before it" (en, de, nb, nn): the host's check compares a line with every earlier line, not only the one
  just before it.

- **The page's Python packages load while the page starts** (`lua/python.lua`, `runtime/pyodide-worker.js`; `ctm.api` 4).
  Components add the Python they will run (`ctm.python.add`: py-exercise's starter and tests, pyodide-interaktiv's
  cells, math-exercise's checkers); the page ends with one list of the Pyodide packages that code imports
  (`<script id="ctm-python-preload">`), found by a text scan against the import map of the pinned release
  (`lua/pyodide-imports.lua`, generated by `scripts/sync-pyodide-imports.py`, checked in CI). The scan reads import
  statements (also across a backslash continuation and with non-ASCII names), the arguments of `importlib.import_module(...)`,
  `import_module(...)` and `__import__(...)`, and the words matplotlib, pylab and mpl_toolkits; other strings (`"click"`,
  `'river'`) are no modules. The page worker (`CTMWorker.page`) loads the list with the dependencies the lock names, once,
  whichever component started the worker. A Run does not wait for another component's packages: the component with the Run
  buttons (pyodide-interaktiv) names itself as the `group` of its sources (`ctm.python.add({group = ...})`) and sets
  `globalThis.__ctmPagePackages` before any worker starts (its group name, or `false` for `preload-packages: true` and `false`), so the
  list is read the same way whichever component asks for the worker first. That group's packages load in stage 2
  (`background.optional`, which the Run waits for); all the others load after stage 2, in the background
  (`background.late`), and no ready signal waits for them. A page without such a component (py-exercise, math-exercise)
  loads the whole list in stage 2, as before: the first Check finds its packages. The component's own packages are fetched together with the required ones, before the first install, so a page's start is not slower
  than the fixed set it replaces. A Check or Run that needs a file that is under way takes part in
  that download (the worker continues the prefetch for it) instead of starting a second one. Best effort: only packages
  the served lock has, a download that fails is a console warning that names the file, and the other packages go on. With
  local assets only the shipped subset lock's packages count. The stdlib, js, pyodide, local modules and unknown names never
  count; nothing reaches micropip or PyPI. `matplotlib_inline` is read as the lock's `matplotlib-inline`.
  `CTMWorker.page({pagePackages: false})` opts out. Tests: `tests/python-preload.test.cjs`,
  `tests/python-preload-runtime.test.cjs`, `tests/worker-stages.test.cjs`, `tests/browser/worker.mjs pagepackages`.
- **AI-feedback settings are kept for the tab by default** (`feedback/ai-feedback.js`). Without
  `ai-feedback: storage:` (and without an integration's own default) the settings, the personal API key included, go to
  `sessionStorage`, no longer to `localStorage`. Keeping them on the device is an explicit choice: `storage: local`, or
  "Remember on this device" in the settings dialog. A configuration that an earlier version saved in `localStorage` under the old fixed name
  is no longer read (see "AI-feedback settings are kept per site" above); the dialog offers it as an import. Saving the dialog
  removes it. Until then nothing moves or deletes it (a shared machine keeps it until someone saves or clears the site's
  data). Tests: `tests/feedback-storage-default.test.cjs`.
- **The guard puts back more of what ordinary learner code changes** (`runtime/pyodide-runtime.js` `_ctm_guard`;
  about 5.5 ms per run with numpy, sympy, matplotlib and pandas loaded, about 2 ms without, and about 30 ms once per page for the
  install; 0.5 ms around a checker call). After a run
  of learner code (`snapshot(True)`), each item on its own, it restores: the attributes of CTM's own modules (`_ctm_*`,
  `ctm_checkers*`) and of `math` and `cmath`; `random`'s stream (a run starts from a fresh seed, see below); the warning filters; `sys.argv`, `sys.tracebacklimit`,
  `sys.set_int_max_str_digits`, `os.environ`; the gc flag, thresholds and debug flags; `sys.settrace` and `sys.setprofile`;
  the handlers of SIGINT and the other common signals; what the run registered with `atexit.register`; the working folder with
  its files; the learner's own modules in `sys.modules`; and, only when already imported, numpy's error state, print options
  and legacy random generator (the same), pandas' options, matplotlib's figures and `rcParams`, sympy's printing settings, the decimal
  context and the root logger (a library first imported during the run is put back to its defaults). It protects against
  accidents, not against a determined learner. Standard modules other than `math` and `cmath` are not restored (out of scope).
  - `random` and numpy's legacy generator: putting the same state back after every run made each Run start from the same
    state, so the learner's "random" numbers repeated; putting nothing back let a run's `seed(1)` (and its draws) move the page's
    own stream (a page cell that did `random.seed(42)` left its sequence). The guard now keeps the page's state, starts the run from
    a fresh seed from the system (`random.seed()`, `np.random.seed()`) and puts the page's state back afterwards (a library first
    imported during the run is seeded from the system again): consecutive runs differ, a `seed(1)` of a run reaches neither the
    next run nor the page.
  - The decimal context is put back in place (the Context object that is current), because under `runPythonAsync` a run has a
    context of its own but shares the page's Context object; numpy's error state and print options are context variables in
    numpy 2 (so a run cannot change the page's) and are put back for numpy 1 and for code that runs in the page's own context.
  - The learner's own modules are those of a file under the working folder that is not under `sys.prefix`, the standard
    library or a folder that was on `sys.path` before the run, or made by hand without a spec. Nothing is dropped when the working
    folder is `/`, and the helper modules of compiled extensions (`cython_runtime`, `_cython_*`) stay: numpy, pandas and
    matplotlib imported during a run stay usable (with the working folder `/` the first version dropped them, and a later
    matplotlib run failed until a reload).
  - The working folder's files are kept up to 2000 entries and 32 MiB (8 MiB per file). Size and modification time say
    which files changed; only those are read, so a run costs a `stat` per file, and the scan stops at the cap instead of listing the rest of a big folder (24 MiB of data files: 2.4 ms per run, 111 ms
    for the first read; 200 MiB: 15 ms and no copy in memory, was +210 ms and a 454 MiB heap). Above the budget the files are not
    kept and `_ctm_guard.SKIPPED` says so. A `MemoryError` is no longer swallowed: it is in `_ctm_guard.FAILED`.
  - `_ctm_guard.LEARNER_SNAPSHOT` is `True` when `snapshot(True)` exists, so that a caller tests for it instead of catching a
    `TypeError`; each item of `snapshot(True)` is fault-tolerant on its own, and `FAILED` names the ones that failed.
  Tests: `tests/guard-restore.test.cjs` and `tests/guard_restore.py` (CPython), `tests/guard-restore-pyodide.test.cjs`
  (Pyodide), one test per effect.
- **Docs: the checkers share the interpreter with learner code**. The comments of
  `runtime/pyodide-runtime.js` and `docs/api.md` no longer suggest that the guard or the call text keeps a determined
  learner from patching the checkers: learner code that runs in the same interpreter (py-exercise, a pyodide-interaktiv
  cell) can rebind the checker modules' attributes, so a verdict from such a page is a self-check, not evidence.
- **Equivalence reasoning input** (ctm-libs 0.10.0; `ui/ctm-equiv-input.js` and `.css`, `lua/equiv.lua` (`ctm.equiv.use()`), catalogue `equiv`, docs/equiv-input.md).
  The shared input of ctm-stack's equivalence reasoning input and math-exercise's `equiv` cells: a list of single-line boxes (an argument
  written line by line) with the host's check under each line. Boxes of 16px or more, no automatic capitalisation, correction or spell
  checking, targets of 44px, a new line from a copy of the line (the Copy button, Shift+Enter), pasted lines become lines, the check of a line
  keeps its height while the learner types (no jump), an accessible name and description and a polite live region. Text is written with
  `textContent`; the TeX of the check goes to the host's `renderTeX` after STACK's markers (`!OR!`, `!LET!`, ...) have become the words of the
  page's language (en, de, nb, nn). The catalogue `equiv` also holds the notices of the hosts (`equivMissing`, `argumentTitle`, `checkLoading`, `checkInvalid`, `checkSteps`, `checkLast`, `checkRuntime`, `checkAuthor`); no existing catalogue, key or file of the runtime, the bootstrap, the feedback code or `lua/ctm.lua` is changed (additive: only new files, the version strings and the CI steps). Tests: `tests/equiv-input.test.cjs`
  and `tests/browser/equiv.mjs` (phone descriptors; a step of the job `ctm-libs tests` in test.yml and of browser.yml).
  Review fixes: a message that echoes the learner's text can be shown as plain text (`plain: true` on a line, `plainMessages: true` for the whole answer), a valid line whose step is marked wrong has no tick beside the red arrow (new catalogue key `stateStepWrong`), two messages of the hosts (`checkTooLarge`: a line that is too large to check, `checkShort`: an answer with fewer lines than the exercise asks for, `checkUngraded`: an answer that the test could not grade; the equiv catalogue only), the instructions say when the lines are checked (the old text said as you type; all four languages), and on a narrow widget (30rem and less) Copy and Remove stay on the row of the box as 44px icon buttons whose words are their accessible names.
  Second review: `checkLast` says that the last line must have the form the exercise expects (the order of terms and factors does not matter, `0.5` is not `1/2`, `2^(1/2)` is not `sqrt(2)`), and two new keys for the hosts, `checkRepeat` (a line that only repeats the line before it is no step) and `checkStart` (the argument starts with the result), in en, de, nb and nn.
- **Drag-and-drop input on a phone** (ctm-libs 0.9.1; `ui/ctm-parsons-input.js` and `.css`, catalogue `parsons`). The widget's
  own width decides the layout: under 32rem (`narrowBelow`) the answer sits on top and the available items below it, both at
  full width; grouping and matching stack their columns (a matching shows, row by row, the row's name and each cell under its column's name); long text and
  formulas wrap; items are at least 44px tall; no sideways scroll inside the widget at 320 to 400px. The layout button is hidden
  when stacked and shows a text label on wide screens. On a touch screen (a coarse pointer, or a touch seen at run time) a tap
  places: it adds an available item to a proof, or selects it for grouping and matching and then a column's button or an empty
  cell places it; a tap on a placed item selects it and shows Up, Down and Return buttons (Remove with `clone`); every change is
  announced. The answer and the change events are those of the same move by drag or keyboard (`kind: 'tap'`); a drag still
  works (delayed touch drag) and is no tap; a locked answer refuses taps (its column buttons are disabled). The keyboard instructions are visually hidden on a
  touch screen (still the description of every item) and appear when the keyboard is used. An empty answer list shows a hint
  ("Tap or drag steps here"; hidden from assistive technology, no item). New keys in the catalogue `parsons` (en, de, nb, nn).
  What the input device changes on the screen (the keyboard help, the hints, the buttons) waits for the click that ends a touch, so
  a tap always places the item that was tapped; the column buttons of a grouping are always there (disabled until an item is
  selected) and have the item's colours (they read on any page in either colour scheme); a drag with an item selected works; a tap
  ends what the keyboard had picked up; with tap the pool's header says "Tap or drag from here:", the hints say "drag" only when tap
  is off and are gone in a locked answer; a stacked matching reads row by row (the row's name, then each cell under its column's
  name) and, stacked, the keys Up and Down follow the places in that order; the selected item has `aria-current` and its own text
  as its name; the clone's bin is a 44px touch target. Selecting an available item moves nothing; selecting a placed item adds one row of
  three buttons under it (not two: they are one row at every width, symbols only under 22rem with the words as their names, `data-compact`)
  and takes it away again. The widget is `touch-action: manipulation` and the wait for a touch's click is 500 ms.
  Tests: `tests/parsons-mobile.test.cjs`, and `tests/browser/parsons.mjs` with phone descriptors. The version is 0.9.1 (the
  widget, `feedback-core.js` and `package.json` follow it; `scripts/sync-feedback-defaults.py` keeps them equal).
- **Shared drag-and-drop input** (`ui/ctm-parsons-input.js`, `ctm.parsons.use()`): ordering (proofs), grouping,
  matching and the grid of STACK's `[[parsons]]` block in one widget, built on Sortable.js, which is vendored at the exact
  version of `package.json` (1.15.6, `ui/vendor`, with its MIT licence, checked by `scripts/vendor-sortable.cjs --check`;
  no network at run time). The answer is STACK's JSON (`[[{"used": ..., "available": [...]}, timestamp]]`, shapes per
  mode in `docs/parsons-input.md`), the `clone` option and the sizes (`item-height`, `item-width`, `width`, `height`,
  `aspect-ratio`) are supported. Every operation works from the keyboard (pick up, move, drop, cancel, return) with live
  announcements, touch uses Sortable's touch handling, the focus ring is visible, and all texts are in the new catalogue
  `parsons` (en, de, nb, nn). Item text is written only through the host's `renderContent` hook (default
  `textContent`); `ParsonsInput.parseAnswer` reads a learner's JSON strictly (no repeated keys, only the question's keys,
  the shape of the mode, size bounds) before any host passes it on; `tests/parsons-vectors.json` holds the vectors that
  the Python reader of ctm-checkers and the STACK engine of ctm-stack also pass. A host may give the `mode` (`proof`,
  `group`, `grid`) explicitly; a proof then shows STACK's header "Construct your solution here:" (in the catalogue's
  languages) and names its list by it, also when the host sends one column. Screen readers get an item's text as it was
  before the host typeset it (`data-text`). The widget's `version` is that of ctm-libs, the version of its dependency
  directory. The catalogues `ctm-stack` and `math-exercise` have the key `parsonsMissing`, the notice of a page whose ctm-libs
  lacks the widget. Its Chromium browser test (`tests/browser/parsons.mjs`) now runs with `test.yml` on every pull request (job
  `parsons-browser`); the three-browser run stays in the manual `browser.yml`.
- A streamed reply that is complete (a `finish_reason`) and then goes quiet
  ends as a success after a short grace period (2 s), instead of an idle
  timeout: a provider that keeps the connection open after finishing no longer
  turns a finished answer into an error.
- Two ctm-libs installations on one page stop it also when they carry the
  same version with different files: the guard
  compares a digest of each installation's files, not only the version,
  because the version alone stayed 0.9.0 across many changes. The digest
  covers every file (`feedback/`, `runtime/`, `ui/`, `locales/`,
  `read-settings.ts` too), skips dotfiles such as `.DS_Store`, and reads CRLF
  as LF; a folder inside `lua/` no longer crashes the render.
- CI tests against ctm-checkers 4cff6aa, the commit the CTM Assessment package
  ships (H3); it used 57823df.
- `ctm-assessment: exam: true` makes an exam build: AI feedback and
  similar-problem generation are off as with `ai-feedback: enabled: false`,
  whatever the profiles and pages say (any level can set it, none can unset
  it), and assets must be local (another value stops the render). Each page's
  render says it is an exam build. Local builds without `exam` keep the warning
  that AI feedback needs an internet connection. `exam: true` and
  `ai-feedback: enabled: false` also count in `metadata-files` and
  `format: html:` metadata at any level when the page has its own map of the
  section, which Quarto's merged metadata then drops.
- A local build of a page with STACK questions (`.stack-question` blocks) stops
  and names the page: they need the online build, because Maxima and SymPy are
  not in the offline bundle. The JSXGraph-board stop names the page too.
  The STACK stop is in `ctm.checkers.use("stack")`, which every STACK card
  calls, so it also holds with `filters: [ctm-stack]` or `[ctm-stack,
  ctm-assessment]`, where ctm-stack converts the blocks before ctm-libs' pass
  or the pass never runs. The jsxgraph filter does not use ctm-libs:
  its stop still needs ctm-libs' pass to run first.
- Streamed replies (generation, solving) are bounded. A stream ends at
  `[DONE]`, without reading or appending what follows. A `finish_reason`
  marks the reply complete, but reading goes on to `[DONE]` or the end of the
  stream, so content after it is kept (the first `finish_reason` used to cut
  `[A,stop][B][C,stop]` to "A"). One that closes before either fails as
  `STREAM_INCOMPLETE` instead of showing a clipped reply as complete. Answer text over 100,000 characters (streamed or
  not) and an event line over 1 MiB fail as `OUTPUT_LIMIT` before they are
  kept. Only content, reasoning and the finish renew the time budget, so
  keep-alive comments no longer hold a request open; every stream also ends
  after twice the budget (600 s for generation). Each limit cancels the reader.
  The feedback interface shows these failures and timeouts in the learner's
  language.
- The Claude (Anthropic SDK) stream has the bounds of the other streams:
  it ends after the time budget without a stream event (the SDK
  drops keep-alive `ping` events, so a provider that sends only those times
  out) and after twice the budget in all; answer text over 100,000 characters
  fails as `OUTPUT_LIMIT` while it streams; a reply that closes before its
  message ends fails as `STREAM_INCOMPLETE`; a stopped request ends even when
  the connection ignores the abort. The SDK no longer repeats a failed request
  by itself (`maxRetries: 0`).
- AI feedback works with Claude: a base URL on api.anthropic.com (the new
  "Claude (Anthropic)" entry under paid services) uses Anthropic's Messages API
  through the official Anthropic SDK instead of chat/completions. Before, the
  browser blocked these requests ("NetworkError when attempting to fetch
  resource"): the API accepts a web page only with the SDK's browser opt-in
  header. The SDK (`feedback/anthropic-sdk.js`, 1.16.0, Apache-2.0) is loaded
  only when Claude is used. Feedback asks for low effort and generation for
  medium (a model without effort is asked again without it); models with a
  refusal fallback get `fallbacks: "default"`. "Fetch models" lists Claude
  models too. CI checks the vendored file against the pinned SDK.
- Settings: a page shows one gear. A component with its own page-level button
  (the Pyodide status row) hands it to `CTMSettings.mount(container, button)`,
  which moves the toolbar there instead of adding a second gear. Sections keep a
  fixed order: AI feedback, answers & storage, then component sections. The four
  storage buttons sit in a 2×2 grid (one column on narrow screens).
- AI feedback settings: the API base URL field offers, through a ▾ at its edge,
  providers students can use for free (OpenRouter, Cerebras, Google Gemini,
  Mistral) and local servers (Ollama, LM Studio); all allow requests from a web
  page. The field stays free text. An ⓘ next to it explains how to get a key for
  the provider the URL belongs to, with a link. After "Fetch models" both model
  fields offer the models through the same ▾ and narrow the list while typing;
  free models come first when the provider reports prices. The two extra model
  selects are gone, and a new fetch clears an earlier error.
- Fixed: package loading no longer writes its progress ("Loading sympy",
  "Loaded mpmath, sympy", "No new packages to load") into a cell's output or
  a checker's evidence. Since Pyodide 0.27.7 (#5621), `loadPackage` prints
  it to the `stdout` given to `loadPyodide`; the worker now passes a silent
  `messageCallback` unless the caller gives its own. Errors still reach
  stderr.
- Image feedback activities can opt into one correction exchange with
  `corrections="true"`. A short clarification is checked against the original
  image and preceding feedback; the replacement restarts at hint 1. Later hints
  retain the clarification, while changed work requires a new upload. Failed or
  cancelled corrections preserve existing feedback and progress. Off by default;
  available for direct API results only.
- Correction activities preserve typed text when a photo is uploaded and lock the
  answer only when image feedback actually offers a correction. Reset always
  unlocks it; `corrections` without image upload warns and is disabled. Policy,
  language and provider-setting changes now request fresh feedback without
  sending with an old key or resetting the visible hint's progress. Correction
  requests include the previous hint level and explicitly exclude higher-level
  solution details; later hints treat the note as a carried-forward clarification.
- A worker that WebKit does not end on Stop now stops itself, also inside
  long C calls (WebKit only: Chromium and Firefox end a terminated worker
  themselves). The page gives each worker a blob URL and revokes it before
  it terminates the worker; the worker's interrupt buffer is a probe that,
  once a command has run for a second, loads that URL at most every 250 ms
  (CPython reads the buffer every 50 eval-breaker checks). A shorter run
  never loads it. Once the URL is gone, the worker
  raises one KeyboardInterrupt, and if the program still runs a second later
  (it catches the interrupt), waits in a JavaScript loop, where WebKit ends
  it. Isolated pages' shared buffer works behind the probe, and CPython's
  clear after each read now clears only the value it read, so a Stop that
  lands between the two is no longer lost. A program of long
  C calls finds out late (with 20 ms calls: about a second), one huge C call
  only at its end.
- Stop on a runaway program no longer leaves a busy thread behind in Safari
  and SEB on macOS and iOS. WebKit does not end a worker that is running a
  WebAssembly loop when the page terminates it; without cross-origin
  isolation (plain LAN HTTP), Stop is such a hard restart, so every Stop of
  `while True: pass` kept one core busy until the tab's process ended, and
  each later restart and the page got slower (the P13 WebKit acceptance saw
  a fourth restart take up to 146 s on a 3-core machine). The worker now sets
  a local interrupt buffer right after loading Pyodide, so CPython calls
  into JavaScript every 50 eval-breaker checks, where WebKit ends the thread.
  Isolated pages replace it with their shared buffer as before. A long call
  inside C code (a huge integer power, a builtin over a vast range) still
  runs to its end once terminated.
- `runtime/pyodide-sympy.json` records the SymPy version the pinned Pyodide
  bundles (0.28.3: SymPy 1.13.3), generated by `scripts/sync-pyodide-sympy.py`
  from Pyodide's own `pyodide-lock.json`; CI (`--check`) fails when it or the
  Pyodide pins drift. ctm-stack pins its build-time host SymPy to it, so a
  native PythonChecker question cannot be built against a SymPy the browser
  refuses (`python-checker-identity`). The browser smoke test reads its
  expected versions from the file.
- Generation requests may take 300 seconds instead of 180, and the time budget
  now applies to each provider request: a corrective retry after a rejected
  reply starts a fresh budget instead of inheriting what was left of the first
  call. Reasoning models used to time out regularly when a retry was needed.
  Ordinary feedback keeps 60 seconds per request.
- Shared Monaco preparation guards WebKit's proactive clipboard workaround
  when the API is unavailable or exam output is active. Both Python editors
  retain normal copy and selectable-text fallbacks without vendor-byte edits.
- With local assets (offline and exam builds) the worker points micropip's
  package index at a path of the site that does not exist, whenever micropip
  is imported: `micropip.install` of a package outside the served lock fails
  on the site instead of asking PyPI; locked packages install as before.
- `MathExerciseRuntime.ensurePyodide` in a worker loads Pyodide only from the
  base its page passes, `ensurePyodide({indexURL})` with the page's
  `MathExerciseRuntime.indexURL`; without it the call fails and nothing
  loads. Before, a worker (no `CTMAssets` there) fell back to jsDelivr
  without a word, also when its page used local or exam assets (review
  2026-11 L18). A worker keeps its first base and refuses another. Pages are
  unchanged. Workers that load the runtime with `importScripts` (stack-wasm-maxima's
  prototype at its next ctm-libs pin) pass the page's `indexURL`.
- Remove the ai-feedback extension alias and the metadata bridge for
  pyodide-interaktiv 1.8 (consolidation L3x). Install CTM Assessment and list
  `ctm-assessment`, or use standalone pyodide-interaktiv 1.9 or later.
  The generated forwarder template stays; stale ai-feedback 0.8.1 folders
  still trigger the migration message when listed beside CTM components.
- AI feedback typesets its math with the page's pinned KaTeX through
  `CTMAssets` (the local copy in a local-asset build) instead of the floating
  `katex@0.16` from jsDelivr; pages without CTM assets keep the release line.
- A local-asset build of a page with JSXGraph boards stops with a message:
  a board is a `data:` frame, where the local MathJax cannot load (until
  step 5b). An author HTTP `jsxgraph.src_mjx_preload` is refused in local
  mode like the other board URLs. The local-asset messages no longer name
  an installer option that does not exist.
- After the learner migrates a legacy math-exercise or pyodide-interaktiv
  feedback configuration and saves, the legacy record, which can hold an
  API key, is removed from both storages; unmigrated records stay importable.
- The filter-order message includes ctm-stack, as the package runs it.


### Added for components

- **ctm-checkers' STACK engine** (ctm-checkers 0.2, consolidation step 2):
  it has a wheel and page script of its own, so that pages with
  math-exercise never carry it. `ctm.checkers.use("stack")`,
  `ctm.checkers.wheel("stack")` and `ctm.checkers.environment(env, "stack")`
  add it for a component that grades STACK questions (stack-sympy); a
  ctm-checkers without it stops the render with the update command.
  `MathExerciseRuntime.ensureCheckers` and `callCheckers` keep one install
  per runtime and payload (`CTMCheckers`, `CTMCheckersStack`), so both work in
  one runtime, in any order: ctm-checkers installed after the STACK engine
  (or again, for a repeated call) replaces the package, so the runtime
  forgets the STACK engine and installs it again on its next call; the
  installs and the calls of one runtime run one after another, in one
  queue, so that no call runs while an install replaces the package (also
  with a component's direct `ensureCheckers`). The load after the install
  walks what the page's scripts installed, so a math page loads no STACK
  module.

### Added for authors

- **Reveals, in Markdown** (lecture and reading switch): `::: {.reading-step title="…"}`
  ("Gå i dybden"), `::: {.hint}`, `::: {.solution}` and
  `::: {.details title="…"}` become closed boxes (`<details>`) in HTML, in
  the courses' look; `.details` is drawn related but distinct (a dashed line,
  no fill), since the switch leaves it alone. Titles are inline Markdown
  (a title such as "2. forsøk" stays as written), with default titles in
  English, German, Bokmål and Nynorsk for every kind. The colours are tints
  over the page, so reveals and the switch stay readable under dark themes,
  also one without a light twin. Headings inside a reveal stay inside it. AI
  feedback reads a reveal as it reads hand-written `<details>`. Other
  formats show reveals open, with the title in bold; `.solution` stays
  Quarto's Solution there.
- **The lecture/reading switch** appears at the top of every page with
  a reading step, or where `::: {.modes}` + `:::` puts it;
  `ctm-assessment: modes: false` leaves it out. The mode lasts for the
  browser tab, per course; printing opens the reading steps.
- **Embedded pages**: `::: {.embed src="…" title="…" height="920px"}` + `:::`.
- **Links into tabs and reveals, on by default** (AC): a link to a heading,
  an anchor or an exercise inside tabs or a closed reveal, from the page or
  from another page, also Back/Forward, opens every enclosing tab and reveal,
  scrolls the target into view below the header, keeps it there while the
  page settles, and focuses it. The browser's own jump to the fragment, which
  WebKit makes late on a busy page, lands there too, also after the tab row
  or the header reflows: a tab title's tab row stays in view, and the focus
  stays where the link put it (that jump leaves nothing focused when its
  target cannot take focus, such as a tab title's). A link wins over a
  grouped tabset's remembered tab without changing it, and keeps the focus. A reload returns to where the reader
  was, or, before the reader has scrolled, typed, clicked or touched, follows
  the link again: so does the reload with which coi-serviceworker makes a
  learner's first visit cross-origin isolated (hosts without COOP/COEP
  headers, such as GitHub Pages). Links to a tab's own heading need CTM
  Assessment's `tab-ids.lua` pre-ast filter.
- **Links into collapsed callouts.** A link to an id inside a collapsible
  Quarto callout (`::: {.callout-note collapse="true"}`) opens the callout
  too, alone or in any nesting with tabs and reveals (a callout inside a tab
  or a reveal, a reveal inside a callout, a callout inside a callout), and a
  link to the callout itself opens it, as a link to a reveal does. It opens
  through Bootstrap's own collapse, so the header's arrow and `aria-expanded`
  follow, and the rest of the link's behaviour (scroll below the header, focus,
  the late jump of WebKit) is unchanged. Before, the target stayed hidden and
  nothing was focused. As before, the script is loaded on pages with a
  tabset or a reveal; a page that has only a collapsible callout does not
  load it.
- **`ctm-assessment: markdown-lint: true`** warns at render time about raw
  HTML that has a Markdown form (`<details>`, `<summary>`, `<div id>`
  anchors, `<iframe>`, a hand-written switch), about tabsets without the
  `tab-ids.lua` line and about a `.details` without a title, naming files
  and lines. It reads nested includes where Quarto finds them: relative to
  the page (or, starting with `/`, to the project), not to the file that
  includes them.

### Changed for authors

- **Reveals take over six class names** (backwards-incompatible for a site
  that uses them; none of the CTM courses, the umbrella or its components
  does). In HTML, `::: {.solution}` is no longer Quarto's visible
  *Solution.* but a closed reveal, and divs with `.hint`, `.details` or
  `.reading-step` become closed reveals too. `::: {.embed}` becomes an
  embedded page (it needs `src` and `title`), and `::: {.modes}` the place of
  the lecture/reading switch.
- **Pages with a tabset load the tab links** (`ctm-ui.css`, `ctm-nav.js`;
  nothing else changes on pages without the new syntax).
  `ctm-assessment: tab-links: false` turns them off; a site that still has
  its own tab-link script sets it until it removes the script. `tab-links`,
  `modes` and `markdown-lint` take `true` or `false`; another value stops
  the render.
- **Render errors of ctm-libs are the message alone**, without a Lua file
  and line in front of it.

- **A build without AI feedback stops at exercises that only AI feedback can
  assess** (breaking for builds without AI feedback; there are no such sites
  yet). With `ai-feedback: enabled: false` or `CTM_FEEDBACK=off`, a page with
  `.ai-feedback` activities, or with a component's exercise that has no
  static check (a math-exercise in `mode: custom` without a `checker`, from
  the math-exercise version that asks ctm-libs), stops the build with one
  error that names every such exercise of the page, says that other pages
  may have more, and shows the setting that decides for all of them. A
  py-exercise without tests does not count: it still runs the code. The new
  setting `ai-feedback: without-ai:` (project, profile, `_metadata.yml` or
  page, the nearest winning) decides instead:
  - `text`: the question stays, without answer box and Check button, with a
    note that the exercise has no automatic feedback in this version
    (English, German, Norwegian Bokmål); the page's build message names
    them. Before, activities became `.ai-feedback-task` without a note.
  - `self-check`: accepted; the same as `text` until exercises have model
    answers to compare with.
  - `drop`: removes those exercises from the page; the build message names
    them and warns that links and cross-references to them no longer
    resolve. Only where you write it; it is never a default.

  Builds with AI feedback do not use the setting; another value stops both
  builds, naming the allowed ones. A CTM filter listed after
  `ctm-libs-end.lua` now stops a build without AI feedback, naming the
  expected order; with AI feedback a build warning names it.

- **pyodide-interaktiv 1.9 runs on ctm-libs** (consolidation step 3): its
  `pyodide:` options are a settings section (key by key on HTML pages, A1
  included; `1` and `0` keep their meaning; other values that broke the
  page's script now warn), its interface strings are the catalogue
  `pyodide-interaktiv` (byte for byte; `ctm-assessment: lang` applies; `nn`
  shows Bokmål), and its Python worker is ctm-libs' (below). On pages with
  Pyodide cells, other components' checks no longer wait for matplotlib and
  the other extra packages (D2): they download in the background without
  getting in a check's way; Pyodide's own cells and Run buttons wait for
  them as before. If they cannot be loaded, the status line says that plots
  are not available (naming the package), other Python code works normally,
  and Retry loads them again.
- **An old ai-feedback 0.8 next to CTM Assessment or pyodide-interaktiv 1.9**
  still stops the page, now with what to do: "AI feedback is part of CTM
  Assessment and of pyodide-interaktiv 1.9: remove ai-feedback from filters:
  and delete the old folder."

### For component developers

- `ctm.fail(message)` stops the render with a message for authors.
- `ctm.ui` (the page's interface, two passes of `ctm.filters()` before
  `ctm.feedback.prepare`), `ctm.sections` (the walk AI feedback's context
  follows: headings, tabs, scopes; lifted from `feedback.lua`) and
  `ctm.source` (the page's Markdown with its included files, nested ones
  too, resolved as Quarto resolves them, for messages that name a file and
  line). In the browser: `CTMNav.reveal(element)` and
  `CTMReveal`. A new catalogue, `ui`, has en, de, nb and nn.
- **For maintainer tools, what markdown-lint and the reveals read**
  (additive; no change to a page or a warning): `ctm.source.read(lines)`
  (one file's lines as the lint reads them: Markdown text without inline
  code and comments, or code, front matter and fences),
  `ctm.ui.rawHTML(lines)` (the raw HTML the lint names, by rule and line)
  and `ctm.ui.defaultTitle(kind, lang)` (a reveal's title without
  `title=`). `ctm.source.scan`, `markdown-lint` and the reveals' titles use
  them, so there is one implementation. They need no page: CTM Assessment's
  course converter runs them with `quarto pandoc lua` (docs/api.md, "Outside
  a render") instead of keeping a copy of these rules.
- `ctm.policy.withoutAI({component, kind, name, text, lang})`: a component
  asks about each of its exercises without a static check and gets nil (AI
  feedback on), `{action = "text", note}` or `{action = "drop"}`; ctm-libs
  keeps the setting, the names, the build message, the error and the note.
  Check that the function exists (older ctm-libs have none).
- **ctm-checkers**, the Python checker library of CTM Assessment
  (consolidation step 2): `ctm.checkers.require(component, api)` (stops
  with the install or update command), `use()` (the HTML dependency
  `ctm-checkers` with its page script, versioned by `checkers.json`'s
  `dependency`), `manifest()`, `wheel()` and `environment(env)` (the wheel on
  `PYTHONPATH` for build-time Python). In the browser,
  `MathExerciseRuntime.ensureCheckers(py)` installs it once per runtime with
  the install code of its page script and loads the whole library (learner
  code that deletes the installed wheel breaks no later call), and
  `callCheckers(py, name, request)` runs a call with a call text that looks
  up no name in the shared namespace (rebinding a name there does not affect
  it), installs again and repeats a call that failed before reaching
  ctm-checkers once (the request still in the namespace tells, no traceback
  needed), and leaves no `_ctm_` name behind. A runtime that was stopped or
  restarted (a stop on the page, or pyodide-interaktiv's restart event) gets
  no further call, since its terminated worker never answers: the call and
  those waiting behind it fail at once, and other runtimes are not held up.
  `_ctm_guard` keeps
  `ctm_checkers` modules; `scriptURL` is the runtime script's URL;
  `ctm.deps.folder(name)`; `ctm.deps.html` takes absolute paths of another
  installation's files. Check that `ctm.checkers` exists (older ctm-libs have
  none).
- **The bootstrap takes options** (`ctm-bootstrap.lua`, byte-identical in
  every component): `{standalone = "<install command>"}` for a component
  that also works without the package with the ctm-libs it ships (the
  messages then name that command; inside the package the package's
  messages apply), and `{api = n}`, the interface level it needs. Without
  options nothing changes, message for message. **`ctm.api` is 2**;
  components asking for 1 accept it.
- **CTMWorker** (`runtime/pyodide-worker.js`, dependency `ctm-worker`,
  `ctm.runtime.worker()`): pyodide-interaktiv 1.8's Python worker and its RPC,
  moved, with plugins (a component's worker-side commands, `capture` and
  `setPrompt`), the two start-up stages of D2 (`proxy.whenSetup`,
  `proxy.retrySetup()`) and the same proxy and globals (`qpyodideReady`,
  `qpyodideInstance`, `_qpyodideGetInstance`, `mainPyodide`,
  `qpyodide-runtime-restart`). `restart()` also rejects the old `whenSetup`
  (the error's `restarted` is true); later calls on the old proxy reject at
  once, and restarting it again returns the same new start. A stage-2
  install waits for a 300 ms pause in the commands, for 5 s at most, so a
  page that calls Python without pause cannot postpone the installs for
  ever, and a check shorter than 5 s meets at most one install. Installs
  take the prefetched bytes once their SHA-256 is the lock file's (the
  worker answers loadPackage's request itself), and the Cache Storage
  `ctm-pyodide-wheels` keeps them for the next page: the browser's HTTP
  cache is not involved (with jsDelivr's weak ETag and no Accept-Ranges,
  Chromium did not serve the full request from cached ranges). On a
  plain-HTTP origin (no crypto.subtle, no Cache Storage) the prefetch fills
  the HTTP cache as before. An install that Pyodide reports as
  failed ends stage 2 with its reason.
  `ctm.runtime.worker()` also writes
  `coi-serviceworker.js` (1.8's file, byte for byte) to the output root and
  adds its tag. `ctm.runtime.indexURL()` reads the one Pyodide constant of
  `runtime/pyodide-runtime.js`.
- `ctm.settings`: the section `pyodide`; `bool(..., {digits = true})` also
  takes 1/0 and true/false in any case. `ctm.locale`: the component and
  catalogue `pyodide-interaktiv` (en, de, sv, nb, da).
- `templates/ai-feedback`: the forwarder pyodide-interaktiv ships, so that
  updating replaces 1.8 projects' ai-feedback 0.8.1 folder
  (`filters: [ai-feedback]` keeps working with one warning).
- Without AI feedback, the bridge's "pyodide-interaktiv feedback" goes into
  the build message only when pyodide-interaktiv did not ask itself (1.9 asks
  under an explicit `pyodide: feedback: true`): Pyodide is named once.
- **Clearer stop for two CTM installations** (`lua/ctm.lua`, no version change). When one of the two installations that a page
  combines is a separately added copy, in an owner folder (`_extensions/<owner>/ctm-libs`, what `quarto add Erasmus-CTM/ctm-libs`
  installs), the message names the owner folder as the thing to remove: "... or remove the separately added copies in
  <project>/_extensions/<owner>." When the project has the package's migration command
  (`_extensions/ctm-assessment/migrate-project.py`), the same message adds "`python3 _extensions/ctm-assessment/migrate-project.py`
  (Windows: `py`) moves all old copies aside; `--undo` brings them back." With two owner-folder copies neither is named. Still
  one message, and the stop itself (versions, or the same version with different files) is unchanged. The stop is raised by
  the copy that loads second, so the clearer message appears only once that copy is new enough: a project whose separately
  added ctm-libs is older than this change still shows the older wording until it is updated (installing the package updates
  the package's own copy). Test: `tests/version-mix.test.cjs`.

## 0.9.0 (CTM Assessment 0.9.0)

The ai-feedback repository becomes **ctm-libs**, the internal library of CTM
Assessment: AI feedback folds into it, and it takes over what the components
shared or copied (settings, languages, the Python runtime, the dependency
locator). Course authors install CTM Assessment only.

### Changed for authors

- **Settings combine key by key in every CTM section** (`ai-feedback`,
  `ctm-assessment`, `math-exercise`, `py-exercise`): a page that sets one
  option of a section keeps the project's other options of that section
  (F-79). Before, a page's own `math-exercise:` map dropped the project's
  `feedback` and `stop-after`.
- **A credential in the metadata stops the render** (`api-key`, `token`,
  `secret`, ... in any CTM section; A1). It was a warning.
- **Two policy keys** (A2): `policy-files` adds up over project, profiles,
  `_metadata.yml` and page; `policy` selects, the nearest setting winning.
  `project-policy`, `page-policy` and `page-policy-files` keep working in 0.9
  with a warning each.
- **Unknown `ai-feedback:` and `ctm-assessment:` options** warn that they
  become errors in 1.0 (A3); `version:` is not an option (A7).
- **Explicit context also sends the section's prose** (A5): with
  `context: notes`, the feedback request holds the listed blocks and then the
  prose of the exercise's own section, without context blocks (the listed
  ones come first, the others belong to other exercises).
- **The AI context stays in the exercise's tab and leaves out closed
  material**, for automatic and explicit context alike: a tab of a tabset
  starts a section as a heading does (nested tabsets too), and after a
  tabset its section goes on without the tabs' prose; the content of
  `<details>` blocks and collapsed callouts (solutions, reading steps,
  hints) is not sent as section prose, except to an exercise inside such a
  block. Before, automatic context could carry other tabs' prose and closed
  solutions. This changes what a feedback request contains, not grading.
- **A site without AI feedback** (P22): `ai-feedback: enabled: false` (for
  example in a profile) or `CTM_FEEDBACK=off`. No page can turn it back on;
  nothing of AI feedback reaches the HTML; pages that asked for it get one
  build message.
- **New key `ctm-assessment: lang`**: the interface language of every
  component. Pages in Nynorsk (`nn`) get the Bokmål interface; region tags
  are understood everywhere (`de-CH` → German).
- **Scripts are cacheable files**: the runtime, the catalogues and the
  feedback files are HTML dependencies, loaded once per page.
- **`filters: [ai-feedback]` is deprecated**: it keeps working in 0.9 with
  one build warning. Use `filters: [ctm-assessment]`.
- **Pyodide 0.28.3** (Python 3.13, SymPy 1.13.3 as before) for the page's
  Python runtime, the version pyodide-interaktiv already uses (D4). On pages
  with pyodide-interaktiv the components use its Python, so a project that
  pins `pyodide: base-url` keeps that version there.
- **A component without CTM Assessment stops** with the install command
  (components' `ctm-bootstrap.lua`; `CTM_COMPONENT_DEV=1` for component
  development).
- Values that were accepted loosely (`py-exercise: submission`,
  `show-test-hints`, `feedback`; a component section that is not a mapping)
  warn that they become errors in 1.0.

### Unchanged

- The `ai-feedback:` section, `.ai-feedback` activities, teaching-policy
  files, the settings dialog and its browser storage ("Remember on this
  device" stays the default; A4).
- The browser API `AIFeedback` (its version is now ctm-libs' version) and
  the policy configuration it reads.
- The Python runtime's interface (`MathExerciseRuntime`).

### For maintainers

- `_extensions/ctm-libs`: `lua/ctm.lua` (the page's instance), `settings`,
  `locale`, `feedback`, `policy`, `runtime`, `deps`; `read-settings.ts` (the
  generalized `read-policies.ts`); `runtime/pyodide-runtime.js` (moved from
  math-exercise, byte-identical at first); `locales/` (`CTMLocales` and the
  catalogues `common`, `math-exercise`, `py-exercise` with Bokmål, `feedback`).
- `bootstrap/ctm-bootstrap.lua`: the file components copy byte for byte.
- `ctm-libs-end.lua`: listed last by the package, prints the page's build
  message about AI feedback left out.
- `_extensions/ai-feedback`: alias for 0.9.x (`feedback-quarto.lua` for
  older components' loaders, `ai-feedback.lua` for `filters: [ai-feedback]`).
- `scripts/sync-feedback-defaults.py` also generates the feedback interface
  strings from `locales/feedback.js` and keeps every version in step;
  `scripts/check-locales.py` checks the catalogues.
- Package `@erasmus-ctm/ctm-libs`.

- P13: standalone math/Python pages use the shared self-hosted worker, with
  cross-component transactions, bounded owned output, explicit input capability,
  shared status/Retry and Stop/restart. Stop cancels queued work without replay.
  A graceful stop can keep variables, so its generic message no longer asserts
  a restart; the worker broker reports a hard restart/reset separately.
