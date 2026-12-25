# Shared equivalence reasoning input

The reasoning editor uses the page theme’s text and background colours. It follows the selected Quarto theme on a page with a light and dark switch or a single theme.

`ctm.equiv.use()` adds the widget `ui/ctm-equiv-input.js`, its styles and the message catalogue `equiv` once per page. It is the
one input for an argument written line by line, each line checked by the host when the learner asks for the check: math-exercise's `::: {.equiv}` cells and
ctm-stack's equivalence reasoning input (STACK's `equiv`) both render through it. It edits and presents; the consumer owns admission
(ctm-checkers' `admitEquiv`), the CAS (STACK's Maxima library) and the grade. The design of the whole input, with the data flow and the
size of the runtime, is in ctm-stack's `docs/equiv-input.md`.

## API

```js
var editor = EquivInput.create({
  labels: CTMLocales.table('equiv', lang),          // optional; English by default
  renderTeX: function (element, tex, options) {},   // the page's own TeX path; default: element.textContent = tex
  onChange: function (event) {}                     // {kind, seq, row, text, lines, rows}
}).mount(container, spec);
editor.read();                // {text, lines, rows}: the non-empty lines (trimmed), and every box
editor.write(textOrList);     // replaces the lines (strict: text only, bounds below)
editor.setValidation(result); // false when result.seq is older than the text; see below
editor.setReadonly(true); editor.focus(); editor.destroy();
```

`spec` is `{name, description?, lines?, readonly?, monospace?, align?, maxLines?}`. The bounds are in `EquivInput.limits`: 200 lines, 2000
characters a line and 32768 in all (the limits of `admitEquiv`; a host admits the lines again, as it does for any answer).

**The check of the lines.** The host reads the lines from `onChange` (every edit, new line, copy, paste and removal; `seq` numbers the text),
admits them, checks them with its CAS and gives the verdict back with `setValidation({seq, state, lines, messages})`. `state` is `'valid'`,
`'invalid'`, `'blank'` or `'error'`; `lines[i]` belongs to the i-th NON-EMPTY line and is `{state: 'valid' | 'invalid' | 'comment', tex,
symbol, domain, message}`: the TeX of the line as the CAS displays it, the TeX of the equivalence sign before it and of its natural
domain after it, and a message in text with `\(...\)` for the TeX in it (with `plain: true` the message is shown as text and never typeset:
a host sets it on a message that echoes what the learner wrote, so that the learner's own `\(...\)` is not set as maths by the page; `plainMessages: true` does the
same for `messages`). A valid line whose step is marked wrong (the red arrow in `symbol`) shows the arrow and no tick. `messages` are about the whole answer (the first line, a mix of
reasoning by equivalence and by equation). While the text changes the check that is shown dims and stays (`aria-busy` on the widget),
so a late answer to older text (`seq`) is dropped.

**Text and TeX.** All text goes in through `textContent`; the widget never builds markup from the author's, the learner's or the CAS's text
and has no inline handler. TeX goes to the host's `renderTeX` only (math-exercise and ctm-stack typeset it with KaTeX, `trust` off), after the
markers that STACK writes into its TeX (`!OR!`, `!AND!`, `!NOT!`, `!NAND!`, `!NOR!`, `!XOR!`, `!XNOR!`, `!IMPLIES!`, `!LET!`, `!SAMEROOTS!`,
`!ANDOR!`, `!MISSINGVAR!`, `!ASSUMEPOSVARS!`, `!ASSUMEPOSREALVARS!`) have been replaced by the words of the catalogue (en, de, nb, nn): plain
text, with a backslash, a brace, a dollar sign and the like removed from the words.

## On a phone

Text of at least 16px (iOS does not zoom on focus), automatic capitalisation, correction and spell checking off, targets of at least 44px, and
the layout follows the widget's own width (a container query): under 30rem the Copy and Remove buttons sit under the box. A new line from a copy
of the line before it: the Copy button of a line, or Shift+Enter. Enter adds an empty line, Backspace on an empty line removes it, the arrow keys
move between lines, and several lines pasted into one box become lines. The check of a line keeps its height while the learner types (it dims
instead of disappearing, and a shorter check leaves the room of the taller one), so nothing below it moves. State is not shown by colour alone: a
tick, a cross or a quotation mark and a visually hidden word go with it.

## Accessibility

The widget is a group named by `answerLabel`, described by the instructions (and `spec.description`); each box is named "Line n of m" and
described by the check of its line; a polite live region (`role="status"`) says each change once: a line added, copied or removed, lines pasted
and the verdict ("All 3 lines are valid.", "Line 2 is not valid: ..."). The focus ring is 3px.

## Tests

`tests/equiv-input.test.cjs` (jsdom: specification, keyboard, copy, paste, check, text safety, tags, locale) and `tests/browser/equiv.mjs`
(Chromium, and the other browsers by hand: Pixel 7 and iPhone 13 at 320, 360 and 400 px and 1280 px wide; sizes, no sideways scroll, no
jump, no request outside the page's server). The catalogue is checked by `scripts/check-locales.py`.
