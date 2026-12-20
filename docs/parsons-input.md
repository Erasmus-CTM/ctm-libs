# Shared drag-and-drop input (Parsons, grouping, matching)

`ctm.parsons.use()` adds Sortable.js, the widget `ui/ctm-parsons-input.js`, its styles and the message catalogue
`parsons` once per page. It is the one drag-and-drop input of CTM Assessment: math-exercise's `parsons` blocks and
ctm-stack's `[[parsons]]` block both render through it. It edits and presents; the consumer owns grading and feedback
(ctm-checkers for math-exercise, `proof.mac` in the Maxima runtime for ctm-stack).

Sortable.js is vendored at the exact version of `package.json` (`ui/vendor/sortable.min.js`, with `sortable.LICENSE`;
`node scripts/vendor-sortable.cjs --check` fails when they differ). A page loads nothing from the network for it. The copy is
wrapped so that it always sets `window.Sortable`, also on a page where the code editor's AMD loader (Monaco's `vs/loader.js`) is present.

## API

```js
var editor = ParsonsInput.create({
  labels: CTMLocales.table('parsons', lang),        // optional; English by default
  renderContent: function (element, text, role) {}, // role: 'item', 'header' or 'index'; default: element.textContent = text
  onChange: function (event) {},                    // {kind: 'drag' | 'key' | 'tap' | 'write' | 'reset', value: editor.read()}
  idPrefix: 'parsons', animation: 80,
  tap: 'auto',                                      // tap to place: 'auto' (a coarse pointer, or a touch seen on the widget), true or false
  narrowBelow: 32                                   // the widget's width (rem) under which the regions stack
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
- **Touch and pointer.** Sortable.js handles pointer and touch (a short press starts a drag so that the page still scrolls); on a
  touch screen a tap places as well, see below.
- **Languages.** All texts are in `locales/parsons.js` (en, de, nb, nn); `CTMLocales.table('parsons', lang)` gives them.

## On a phone

**Narrow layout.** A resize observer on the widget itself (not the window) sets `data-narrow="true"` while the widget is less
than 32 rem wide (`narrowBelow`, in rem), and `data-narrow="false"` otherwise; it is measured when the widget is mounted, so
the first paint is already right. A widget in a narrow column on a wide screen is narrow too, and one that is hidden (no
width) keeps its last state. Narrow means: the answer on top at full width and the available items below it at full width;
grouping stacks its columns, and a matching is shown row by row: the row's name (the index text, else "Row n"), then each of
its cells under the name of its column, and the available items last (the cells are still named by their column and row for a
screen reader, and the DOM order is the columns' as before); the lists are vertical whatever the layout button last set (the
button is hidden). **The keys while stacked:** the axes are those of the vertical layout, so with `transpose: true` they are not
the ones the button had set: Up and Down move along the list (in a matching: to the previous or next place in the order shown,
row by row, each row's columns in turn; the item in that place goes back to the place the moved one left), Left and Right move
between the columns (in a matching: to the same row of the previous or next column; the available items come after the last
column). Without a grab the focus follows the same order. The same keys in the wide layout are unchanged. Long text and formulas wrap (a display formula that cannot wrap scrolls inside its item, never clips and never
widens the widget); items have less padding and are at least 44 px tall. Nothing scrolls sideways inside the widget at
320 to 400 px. On a wide screen the layout button shows its text ("Switch layout") with the longer sentence as its title.

**Tap to place.** Active when the primary pointer is coarse (`(pointer: coarse)`) or once a touch pointer has been seen on
the widget (a laptop with a touch screen: a mouse switches it off again); `tap: true` or `false` in the options forces it. With
a mouse a click does nothing, as before.

| Tap on | Result |
|---|---|
| an available item, in a proof | it is added to the end of the answer (a copy, with `clone`) |
| an available item, in grouping or matching | it is selected; then a tap on a column's button "Place in ..." (or its header, or the list) or on an empty cell places it at the end of the column or in the cell |
| a placed item | it is selected and shows the buttons Up, Down and Return (Remove, with `clone`); in grouping and matching a tap on another column's button or an empty cell moves it there, and a tap on the available items returns it |
| the selected item | it is let go |
| an occupied cell (in a matching) | it takes no second item: a tap on its item selects that item (a finger's tap near the edge of a cell lands on the item the browser snaps it to); a click that reaches the cell itself is refused ("That place is taken.") |

The buttons "Place in ..." of the columns are there whenever tap is on, disabled until an item is selected (and the one of the
column a placed item is in), so that selecting an available item moves nothing on the screen (selecting a placed item adds one row of buttons under it, and takes it away again); the colours of the buttons are the item's, so they
read on any page in either colour scheme. The selected item has `aria-current="true"` and is named by its own text (not by its
buttons). The selection is marked by a thick outline, a dashed border and a check mark as well as by colour, and the possible
places are outlined. Every change is announced in the live region. Up, Down and Return do what the arrow keys and Delete do, so the
answer and the `onChange` events (`value` of `editor.read()`) are the ones a drag of the same move makes, with `kind: 'tap'`;
selecting changes nothing and sends no event. A tap that ends a drag, or whose pointer moved more than 10 px, is no tap; a
drag leaves a selection alone (its buttons keep their room, so nothing moves under the finger) and ends it when it ends;
a tap ends what the keyboard had picked up; Sortable's delayed touch drag (120 ms) is as before, and the buttons start no drag. A locked
answer (`readonly`) refuses taps and says so (the tools of a selection are gone, and the column buttons are disabled: a tap on one does nothing); it shows no hints.

**The buttons of a selected item** (Up, Down, Return; Remove with `clone`) are always one row of three equal buttons, at least 44 px tall. Under 22 rem of the widget's width (`data-compact="true"`) they show their symbols only (↑ ↓ ↩ ✕); the words stay in the page, visually hidden, as the buttons' names. The widget has `touch-action: manipulation`, and a change of the view that waited for a touch's click is made 500 ms after the pointer comes up if no click came.

**Keyboard help.** On a touch screen the keyboard instructions are visually hidden (`ctm-parsons-help-hidden`) but stay in the
page: every item is still described by them, so a screen reader reads them. They show when the keyboard is used in the widget
and hide again at the next touch. With a mouse they are shown as before. What the input device changes on the screen (these
instructions, the tap marker and the buttons that follow it, the wording of the hints and the pool's header) changes after the
click that ends a touch, never between the finger going down and the click, so that nothing moves under the finger. The
keyboard works the same everywhere (in the stacked layout see above).

**Empty answer.** An empty answer list (each cell in a matching) shows a hint, "Tap or drag steps here", "Tap or drag items
here" in a column and "Tap or drag here" in a cell (`emptyAnswer`, `emptyColumn`, `emptyCell`); without tap the hint says
only "drag" (`emptyAnswerDrag`, `emptyColumnDrag`, `emptyCellDrag`), and a locked answer shows none. It is a list element
hidden from assistive technology (`aria-hidden`), no item (not counted, not in `read()`), and goes with the first item. With
tap the header of the available items reads "Tap or drag from here:" (`availableHeaderTap`), unless the author gave one.
On a touch screen the clone's bin is at least 44 px tall.

The texts are in the catalogue `parsons` (en, de, nb, nn); a host that passes an older table gets the English defaults for the
new keys.

## Tests

`tests/parsons-input.test.cjs` (jsdom: the specification, every mode's JSON, adversarial answers, the keyboard and the
announcements, the hook, the labels, the Lua dependency), `tests/parsons-mobile.test.cjs` (jsdom: the narrow switch, tap
to place equal to drag and keyboard for ordering, clone, grouping and matching, the locked answer, the empty hint, the
hidden but described keyboard help, the view that waits for the end of a touch, the always-present column buttons, the grid
row by row and its keys, the new texts) and `tests/browser/parsons.mjs` (Chromium, Firefox, WebKit: the buttons of a selected placed item in one row in every language and width, a pointer drag,
the keyboard and the focus ring, touch events in Chromium, no network request beyond the page's server; phone descriptors
(Pixel 7, iPhone 13) at 320, 360 and 400 px with no sideways scroll, the tap flows and the hidden help, a real touch that must
place the item tapped after the keyboard was used and on a touch laptop, a drag with an item selected, the matching row by
row, the contrast of the new controls in both colour schemes, and a 1280 px screen with the layout button and the drag).
The Chromium run is part of `test.yml` (job `parsons-browser`) and so runs on every pull request; the three-browser run is
in `browser.yml` (manual).
