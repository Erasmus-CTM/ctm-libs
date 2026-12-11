# Shared drag-and-drop input (Parsons, grouping, matching)

`ctm.parsons.use()` adds Sortable.js, the widget `ui/ctm-parsons-input.js`, its styles and the message catalogue
`parsons` once per page. It is the one drag-and-drop input of CTM Assessment: math-exercise's `parsons` blocks and
ctm-stack's `[[parsons]]` block both render through it. It edits and presents; the consumer owns grading and feedback
(ctm-checkers for math-exercise, `proof.mac` in the Maxima runtime for ctm-stack).

Sortable.js is vendored at the exact version of `package.json` (`ui/vendor/sortable.min.js`, with `sortable.LICENSE`;
`node scripts/vendor-sortable.cjs --check` fails when they differ). A page loads nothing from the network for it.

## API

```js
var editor = ParsonsInput.create({
  labels: CTMLocales.table('parsons', lang),        // optional; English by default
  renderContent: function (element, text, role) {}, // role: 'item', 'header' or 'index'; default: element.textContent = text
  onChange: function (event) {},                    // {kind: 'drag' | 'key' | 'write' | 'reset', value: editor.read()}
  idPrefix: 'parsons', animation: 80
}).mount(container, spec);
editor.read();    // {type: 'parsons', mode, columns, rows, clone, used, available, ts, json}
editor.write(v);  // STACK's JSON (text) or the parsed list; strict, see below
editor.reset(); editor.setState({status, items, readonly}); editor.setReadonly(true); editor.flip(); editor.focus(); editor.destroy();
```

`spec` is `{name, label, items: [{key, text, label?}], mode?, columns?, rows?, transpose?, clone?, log?, readonly?, headers?,
availableHeader?, index?, itemHeight?, itemWidth?, width?, height?, aspectRatio?, initial?}`. The mode follows from
`columns` and `rows` as in STACK: neither is a proof (one ordered list), `columns` alone is grouping, both are a grid
(`rows` without `columns` is an error). A host that knows its block may give `mode` (`'proof'`, `'group'` or `'grid'`), which
wins over that rule and must fit `columns` and `rows`: a proof has no rows and at most one column, grouping needs `columns` and
no rows, a grid needs both. A proof shows STACK's header "Construct your solution here:" (`usedHeader` of the catalogue,
translated) and its list is named by it; a grouping of one column is headed "1". `headers` has one text for each column, `index` (grid only) `rows + 1` texts
(the first is the corner), `itemHeight` and `itemWidth` are pixels, `width` and `height` CSS lengths with a unit, and
`aspectRatio` a number or a fraction, with at most two of the three sizes. The bounds are in `ParsonsInput.limits` (400
items, 12 columns, 30 rows, 240 cells).

**Item text.** The widget never builds markup from author or learner text. It calls `renderContent`, which the host
implements with the sanitiser and the TeX guards of its own page (math-exercise: the escaped text with math spans;
ctm-stack: the engine's `sanitise`). Without a hook the text is set with `textContent`. The widget has no inline
handlers and uses `innerHTML` for nothing.
What a screen reader announces for an item is read right after the hook returns and kept in `data-text`, before the host
typesets it; a host that typesets inside the hook sets `data-text` on the element first, with the words to be read.
An item's `label` takes precedence.

## The answer: STACK's JSON

`editor.read().json` is the text STACK's Parsons input stores in its field:

```
[[{"used": USED, "available": [KEY, ...]}, TIMESTAMP]]
```

`TIMESTAMP` is whole seconds since 1970. With `log: true` the list holds every state, newest first (only states that
differ; at most 200). `USED[column][row]` is a list of keys, by mode:

| mode | `columns` / `rows` | shape of `used` | example |
|---|---|---|---|
| proof | none | 1 × 1 × any: one ordered list | `[[["a","b"]]]` |
| grouping | `columns` = n | n × 1 × any: n lists | `[[["a","b"]],[["c"]]]` |
| grid | `columns` = n, `rows` = m | n × m × (0 or 1): a cell holds at most one key | `[[["a"],[]],[[],["b"]]]` |

`available` lists the keys that are in no answer list. With `clone: true` an item may be used any number of times and
`available` always holds every key. The keys are whatever the host gave the items (ctm-stack passes the Base64 keys of
`parsons_encode`, math-exercise the plain keys of the exercise).

## Reading an answer strictly

`ParsonsInput.parseAnswer(text, {keys, columns, rows, clone, log})` is what `write()` uses and what a host should use
on any text that came from a learner before it goes anywhere else. It needs no DOM. It throws unless the text is
well-formed JSON without repeated object keys, at most 262144 characters and 8 levels deep; every state is an object
of exactly the keys `used` and `available` and a whole, non-negative timestamp; `used` has the shape of the mode
(`columns` lists of `1` or `rows` lists); all entries are text keys from `keys`; and without `clone` no key occurs
twice. It returns `{states: [{used, available, ts}]}`, newest first, and `ParsonsInput.stateJSON(states)` writes
canonical JSON again, which is what ctm-stack quotes into the Maxima runtime and ctm-checkers reads.

## Accessibility

- **Keyboard.** Every operation works without a pointer. Arrow keys move the focus between items (one tab stop for
  the widget). Space or Enter picks the focused item up; the arrow keys then move it along its list and to the next list
  in the arrow's direction (in a grid, cell by cell; an occupied cell swaps along a column and refuses across);
  Space or Enter drops it; Escape puts it back where it was; Delete returns it to the available items (removes a copy
  in clone mode). In clone mode, Space on an available item picks up a copy. The layout button switches vertical and
  horizontal layout, and the arrow keys follow what is on the screen.
- **Announcements.** A polite live region (`role="status"`) announces every pick-up, move, drop, cancellation,
  return, removal and layout change with the item, the list and the position.
- **Names.** The widget is a group with an accessible name; each list is named by its header (and row index in a grid),
  each item has a role description and the instructions as its description.
- **Focus.** A visible focus ring (3 px, high contrast, light and dark), and a picked-up item has its own mark.
- **Touch and pointer.** Sortable.js handles pointer and touch (a short press starts a drag so that the page still scrolls).
- **Languages.** All texts are in `locales/parsons.js` (en, de, nb, nn); `CTMLocales.table('parsons', lang)` gives them.

## Tests

`tests/parsons-input.test.cjs` (jsdom: the specification, every mode's JSON, adversarial answers, the keyboard and the
announcements, the hook, the labels, the Lua dependency) and `tests/browser/parsons.mjs` (Chromium, Firefox, WebKit: a
pointer drag, the keyboard and the focus ring, touch events in Chromium, no network request beyond the page's server).
The Chromium run is part of `test.yml` (job `parsons-browser`) and so runs on every pull request; the three-browser run is
in `browser.yml` (manual).
