/* Shared drag-and-drop input: ordering (proofs), grouping and matching, as STACK's [[parsons]] block
 * makes them. AGPL-3.0-or-later. Editing and presentation only: a consumer owns grading and feedback.
 *
 * Built on Sortable.js (ui/vendor/sortable.min.js, MIT, no network at run time). Every operation also works
 * from the keyboard (pick up, move, drop, cancel, return) with live announcements; touch uses Sortable's own
 * touch handling. Item text is written only through the consumer's `renderContent` (default: textContent);
 * this file never sets markup from author or learner text, and attaches no inline handlers.
 *
 * The answer is STACK's JSON, exactly as STACK's Parsons input stores it:
 *   [[{"used": USED, "available": [key, ...]}, TIMESTAMP]]            (several states, newest first, with log)
 *   USED[column][row] is a list of keys: proof (neither columns nor rows) 1 x 1 x any, grouping (columns) n x 1 x any,
 *   grid (columns and rows) n x m x (0 or 1).
 * ParsonsInput.parseAnswer(text, spec) is the strict reader of that text (also for hosts that have no DOM). */
(function (root) {
  'use strict';
  var VERSION = '0.9.0'; // the version of ctm-libs (_extension.yml), which names the dependency directory; tests/parsons-input.test.cjs keeps them equal
  var LIMITS = { items: 400, columns: 12, rows: 30, cells: 240, keyLength: 200, textLength: 20000, states: 200, usedTotal: 400,
    chars: 262144, depth: 8, timestamp: 99999999999 };
  var LENGTH = /^(?:[0-9]+|[0-9]*\.[0-9]+)(?:vmin|vmax|rem|em|ex|px|cm|mm|in|pt|pc|ch|vh|vw|%)$/;
  var RATIO = /^[0-9]{1,4}(?:\.[0-9]{1,4})?(?:\s*\/\s*[0-9]{1,4}(?:\.[0-9]{1,4})?)?$/;
  var has = function (object, key) { return Object.prototype.hasOwnProperty.call(object, key); };
  function fail(message) { throw new Error('parsons-input: ' + message); }

  // ---------------------------------------------------------------- labels (English; hosts pass CTMLocales.table('parsons', lang))
  function sub(text, values) { return text.replace(/\{(\w+)\}/g, function (m, name) { return has(values, name) ? String(values[name]) : m; }); }
  var DEFAULTS = {
    usedHeader: 'Construct your solution here:', availableHeader: 'Drag from here:',
    instructions: 'To move an item with the keyboard: press Space or Enter to pick it up, use the arrow keys to move it, press Space or Enter to drop it and Escape to cancel. Delete returns a picked-up or focused item.',
    itemRole: 'draggable item', listAvailable: 'Available items',
    listAnswer: function (n) { return 'Answer list ' + n; },
    listCell: function (c, r) { return c + ', ' + r; },
    listColumn: function (n) { return 'Column ' + n; }, listRow: function (n) { return 'Row ' + n; },
    grabbed: function (i, l, p, c) { return sub('Picked up {i}, position {p} of {c} in {l}.', { i: i, l: l, p: p, c: c }); },
    moved: function (i, l, p, c) { return sub('{i}, position {p} of {c} in {l}.', { i: i, l: l, p: p, c: c }); },
    dropped: function (i, l, p, c) { return sub('Dropped {i}, position {p} of {c} in {l}.', { i: i, l: l, p: p, c: c }); },
    cancelled: function (i, l) { return 'Move cancelled; ' + i + ' is back in ' + l + '.'; },
    returned: function (i) { return i + ' returned to the available items.'; },
    removed: function (i) { return i + ' removed from the answer.'; },
    copied: function (i, l) { return 'A copy of ' + i + ' was added to ' + l + '.'; },
    firstPosition: 'Already first.', lastPosition: 'Already last.', noNeighbour: 'There is no list in that direction.',
    cellTaken: 'That place is taken.', listFull: function (l) { return 'There is no free place in ' + l + '.'; },
    nothingHere: 'Nothing to pick up here.',
    flip: 'Switch between vertical and horizontal layout', layoutVertical: 'Vertical layout.', layoutHorizontal: 'Horizontal layout.',
    clearAll: 'Remove all items from the answer', clearedAll: 'All items removed from the answer.',
    bin: 'Drop an item here to remove it', readonly: 'The answer is locked.',
    answerLabel: function (name) { return 'Drag and drop answer: ' + name; }
  };
  function labelSet(given) {
    var out = {}, source = given || {};
    Object.keys(DEFAULTS).forEach(function (key) {
      var value = has(source, key) ? source[key] : DEFAULTS[key];
      out[key] = typeof value === 'function' ? value : (typeof DEFAULTS[key] === 'function' ? DEFAULTS[key] : String(value));
    });
    return out;
  }

  // ---------------------------------------------------------------- strict JSON (duplicate keys are an error)
  function strictParse(text, maxChars) {
    if (typeof text !== 'string') fail('the answer is not text');
    if (text.length > (maxChars || LIMITS.chars)) fail('the answer is too long');
    var pos = 0;
    function space() { while (pos < text.length && ' \t\n\r'.indexOf(text.charAt(pos)) >= 0) pos++; }
    function value(depth) {
      if (depth > LIMITS.depth) fail('the answer is nested too deeply');
      space();
      var c = text.charAt(pos);
      if (c === '{') {
        pos++; var object = Object.create(null); space();
        if (text.charAt(pos) === '}') { pos++; return object; }
        for (;;) {
          space();
          if (text.charAt(pos) !== '"') fail('an object key must be a string');
          var key = string();
          if (has(object, key)) fail('the answer repeats the key ' + JSON.stringify(key.slice(0, 40)));
          space();
          if (text.charAt(pos++) !== ':') fail('a colon is missing');
          object[key] = value(depth + 1); space();
          var d = text.charAt(pos++);
          if (d === '}') return object;
          if (d !== ',') fail('a comma or } is missing');
        }
      }
      if (c === '[') {
        pos++; var list = []; space();
        if (text.charAt(pos) === ']') { pos++; return list; }
        for (;;) {
          list.push(value(depth + 1)); space();
          var e = text.charAt(pos++);
          if (e === ']') return list;
          if (e !== ',') fail('a comma or ] is missing');
        }
      }
      if (c === '"') return string();
      var m = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(pos, pos + 40));
      if (m) { pos += m[0].length; return Number(m[0]); }
      if (text.substr(pos, 4) === 'true') { pos += 4; return true; }
      if (text.substr(pos, 5) === 'false') { pos += 5; return false; }
      if (text.substr(pos, 4) === 'null') { pos += 4; return null; }
      fail('the answer is not well-formed JSON');
    }
    function string() {
      var start = pos++;
      while (pos < text.length) {
        var ch = text.charAt(pos);
        if (ch === '\\') pos += 2;
        else if (ch === '"') { pos++; try { return JSON.parse(text.slice(start, pos)); } catch (error) { fail('a string of the answer is not well-formed'); } }
        else pos++;
      }
      return fail('a string of the answer is not closed');
    }
    var result = value(0); space();
    if (pos !== text.length) fail('the answer has text after the JSON');
    return result;
  }

  // ---------------------------------------------------------------- the specification
  function cssLength(name, value) {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string' || !LENGTH.test(value)) fail(name + ' needs a number and a CSS unit, such as 500px');
    return value;
  }
  function normalizeSpec(spec) {
    if (!spec || typeof spec !== 'object') fail('missing specification');
    var name = spec.name === undefined ? 'parsons' : spec.name;
    if (typeof name !== 'string' || name.length > 200) fail('invalid name');
    if (!Array.isArray(spec.items) || !spec.items.length || spec.items.length > LIMITS.items) fail('items: a list of 1 to ' + LIMITS.items + ' items');
    var seen = Object.create(null), items = spec.items.map(function (item) {
      if (!item || typeof item.key !== 'string' || !item.key || item.key.length > LIMITS.keyLength) fail('every item needs a key of 1 to ' + LIMITS.keyLength + ' characters');
      if (seen[item.key]) fail('duplicate item key');
      seen[item.key] = true;
      if (item.text !== undefined && (typeof item.text !== 'string' || item.text.length > LIMITS.textLength)) fail('invalid item text');
      if (item.label !== undefined && (typeof item.label !== 'string' || item.label.length > 500)) fail('invalid item label');
      return { key: item.key, text: item.text === undefined ? '' : item.text, label: item.label };
    });
    function count(key, max) {
      var v = spec[key];
      if (v === undefined || v === null) return null;
      if (!Number.isInteger(v) || v < 1 || v > max) fail(key + ' must be a whole number from 1 to ' + max);
      return v;
    }
    var columns = count('columns', LIMITS.columns), rows = count('rows', LIMITS.rows), given = spec.mode;
    // An explicit mode wins over the shape that columns and rows would give; a host that knows the block (proof, grouping, grid)
    // says so and has no need to leave `columns` out for a proof.
    if (given !== undefined && given !== null && ['proof', 'group', 'grid'].indexOf(given) < 0) fail('mode must be proof, group or grid');
    if (given === 'proof') { if (rows !== null || (columns !== null && columns !== 1)) fail('a proof has one list: no rows and at most one column'); columns = null; }
    else if (given === 'group' && (columns === null || rows !== null)) fail('grouping needs columns and no rows');
    else if (given === 'grid' && (columns === null || rows === null)) fail('a grid needs columns and rows');
    if (rows !== null && columns === null) fail('rows need columns');
    var mode = given || (columns === null ? 'proof' : rows === null ? 'group' : 'grid');
    if (mode === 'proof') columns = 1;
    if (mode === 'grid' && columns * rows > LIMITS.cells) fail('the grid has too many cells');
    ['transpose', 'clone', 'log', 'readonly'].forEach(function (flag) { if (spec[flag] !== undefined && typeof spec[flag] !== 'boolean') fail(flag + ' must be true or false'); });
    var headers = spec.headers;
    if (headers !== undefined) {
      if (!Array.isArray(headers) || headers.length !== columns || headers.some(function (h) { return typeof h !== 'string' || h.length > LIMITS.textLength; })) fail('headers: one text for each of the ' + columns + ' columns');
    }
    if (spec.availableHeader !== undefined && (typeof spec.availableHeader !== 'string' || spec.availableHeader.length > LIMITS.textLength)) fail('invalid available header');
    var index = spec.index;
    if (index !== undefined) {
      if (mode !== 'grid') fail('an index needs both columns and rows');
      if (!Array.isArray(index) || index.length !== rows + 1 || index.some(function (h) { return typeof h !== 'string' || h.length > LIMITS.textLength; })) fail('index: one text for the corner and each row');
    }
    function pixels(key) {
      var v = spec[key];
      if (v === undefined || v === null) return null;
      if (!Number.isInteger(v) || v < 20 || v > 2000) fail(key + ' must be a whole number of pixels from 20 to 2000');
      return v;
    }
    if (spec.aspectRatio !== undefined && spec.aspectRatio !== null && (typeof spec.aspectRatio !== 'string' || !RATIO.test(spec.aspectRatio))) fail('aspectRatio must be a number or a fraction such as 4/3');
    var width = cssLength('width', spec.width), height = cssLength('height', spec.height), aspect = spec.aspectRatio || null;
    if (aspect && width && height) fail('width, height and aspectRatio together over-define the size');
    if (aspect && !width && !height) fail('aspectRatio needs a width or a height');
    return { name: name, label: typeof spec.label === 'string' ? spec.label : name, items: items, mode: mode, columns: columns, rows: mode === 'grid' ? rows : null,
      transpose: !!spec.transpose, clone: !!spec.clone, log: !!spec.log, readonly: !!spec.readonly, headers: headers, availableHeader: spec.availableHeader,
      index: index, itemHeight: pixels('itemHeight'), itemWidth: pixels('itemWidth'), width: width, height: height, aspectRatio: aspect, initial: spec.initial };
  }

  // ---------------------------------------------------------------- the answer text
  // The strict reader of STACK's JSON. `spec` carries what the question fixes: keys (the item keys), columns, rows, clone, log.
  // Returns {states: [{used, available, ts}]} (newest first) or throws. Unknown keys, repeated keys (not in clone mode), a wrong shape,
  // non-string values and sizes beyond the bounds are errors; an answer that omits keys is allowed (they are in no list).
  function parseAnswer(text, spec) {
    spec = spec || {};
    var known = null;
    if (spec.keys !== undefined) {
      if (!Array.isArray(spec.keys)) fail('spec.keys must be a list');
      known = Object.create(null); spec.keys.forEach(function (k) { known[k] = true; });
    }
    var columns = spec.columns === undefined || spec.columns === null ? 1 : spec.columns;
    var rows = spec.rows === undefined ? null : spec.rows;
    var grid = rows !== null;
    var parsed = strictParse(text, spec.maxChars);
    if (!Array.isArray(parsed) || !parsed.length) fail('the answer must be a list of states');
    if (parsed.length > (spec.log ? LIMITS.states : 1)) fail(spec.log ? 'the answer has too many states' : 'the answer must hold exactly one state');
    var states = parsed.map(function (entry) {
      if (!Array.isArray(entry) || entry.length !== 2) fail('a state is a list of an object and a timestamp');
      var body = entry[0], ts = entry[1];
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail('a state needs an object');
      var names = Object.keys(body).sort();
      if (names.length !== 2 || names[0] !== 'available' || names[1] !== 'used') fail('a state object has exactly the keys used and available');
      if (!Number.isInteger(ts) || ts < 0 || ts > LIMITS.timestamp) fail('the timestamp must be a whole number of seconds');
      var seen = Object.create(null), total = 0;
      function keyList(list, where, max) {
        if (!Array.isArray(list)) fail(where + ' must be a list');
        if (list.length > max) fail(where + ' is too long');
        list.forEach(function (k) {
          if (typeof k !== 'string') fail(where + ' may hold text keys only');
          if (k.length > LIMITS.keyLength) fail('a key is too long');
          if (known && !known[k]) fail('unknown key ' + JSON.stringify(k.slice(0, 40)));
          if (!spec.clone) { if (seen[k]) fail('the key ' + JSON.stringify(k.slice(0, 40)) + ' is used twice'); seen[k] = true; }
        });
        return list.slice();
      }
      var used = body.used;
      if (!Array.isArray(used) || used.length !== columns) fail('used must have ' + columns + ' column' + (columns === 1 ? '' : 's'));
      used = used.map(function (column) {
        var expected = grid ? rows : 1;
        if (!Array.isArray(column) || column.length !== expected) fail('every column of used must have ' + expected + (grid ? ' cells' : ' list'));
        return column.map(function (cell) {
          var limit = grid ? 1 : (spec.clone ? LIMITS.usedTotal : (known ? Object.keys(known).length : LIMITS.usedTotal));
          var list = keyList(cell, 'a list of used', limit);
          total += list.length;
          return list;
        });
      });
      if (total > LIMITS.usedTotal) fail('too many used items');
      var available = keyList(body.available, 'available', LIMITS.usedTotal);
      return { used: used, available: available, ts: ts };
    });
    return { states: states };
  }
  function stateJSON(states) {
    return JSON.stringify(states.map(function (s) { return [{ used: s.used, available: s.available }, s.ts]; }));
  }

  // ---------------------------------------------------------------- the editor
  var counter = 0;
  function create(options) {
    options = options || {};
    var L = labelSet(options.labels);
    function say(key) {
      var value = L[key], args = Array.prototype.slice.call(arguments, 1);
      return typeof value === 'function' ? value.apply(null, args) : value;
    }
    function sortableLibrary() {
      var lib = options.Sortable || root.Sortable;
      if (!lib || typeof lib.create !== 'function') fail('Sortable.js is not loaded');
      return lib;
    }
    function mount(container, rawSpec) {
      if (container.parsonsInput) container.parsonsInput.destroy();
      var spec = normalizeSpec(rawSpec), doc = container.ownerDocument, Sortable = sortableLibrary();
      var id = (options.idPrefix || 'parsons') + '-' + (++counter);
      var render = typeof options.renderContent === 'function' ? options.renderContent : function (el, text) { el.textContent = text; };
      var byKey = Object.create(null); spec.items.forEach(function (item) { byKey[item.key] = item; });
      var destroyed = false, listeners = [], sortables = [], grab = null, orientation = spec.transpose ? 'row' : 'col', lastTs = 0;
      var history = [], pending = false, suppress = false;
      function alive() { if (destroyed) fail('editor destroyed'); }
      function el(tag, className, attributes) {
        var node = doc.createElement(tag);
        if (className) node.className = className;
        if (attributes) Object.keys(attributes).forEach(function (k) { node.setAttribute(k, attributes[k]); });
        return node;
      }
      function listen(target, type, fn) { target.addEventListener(type, fn); listeners.push(function () { target.removeEventListener(type, fn); }); }
      container.textContent = '';
      var wrap = el('div', 'ctm-parsons', { 'data-mode': spec.mode, 'data-orientation': orientation, role: 'group', 'aria-label': say('answerLabel', spec.label) });
      if (spec.clone) wrap.setAttribute('data-clone', 'true');
      if (spec.readonly) wrap.setAttribute('data-readonly', 'true');
      if (spec.width) wrap.style.setProperty('--ctm-parsons-width', spec.width);
      if (spec.height) wrap.style.setProperty('--ctm-parsons-height', spec.height);
      if (spec.aspectRatio) wrap.style.setProperty('--ctm-parsons-aspect', spec.aspectRatio);
      if (spec.itemHeight) wrap.style.setProperty('--ctm-parsons-item-height', spec.itemHeight + 'px');
      if (spec.itemWidth) wrap.style.setProperty('--ctm-parsons-item-width', spec.itemWidth + 'px');
      wrap.style.setProperty('--ctm-parsons-columns', String(spec.columns));
      wrap.style.setProperty('--ctm-parsons-rows', String(spec.rows || 1));
      var helpId = id + '-help', live = el('div', 'ctm-parsons-live', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
      var help = el('p', 'ctm-parsons-help', { id: helpId }); help.textContent = say('instructions');
      var bar = el('div', 'ctm-parsons-toolbar');
      var flip = el('button', 'ctm-parsons-button ctm-parsons-flip', { type: 'button', 'aria-label': say('flip'), title: say('flip') }); flip.textContent = '⇅';
      bar.appendChild(flip);
      var clear = null, bin = null;
      if (spec.clone) {
        clear = el('button', 'ctm-parsons-button ctm-parsons-clear', { type: 'button', 'aria-label': say('clearAll'), title: say('clearAll') }); clear.textContent = '✕';
        bar.appendChild(clear);
        bin = el('ul', 'ctm-parsons-bin', { 'aria-label': say('bin'), role: 'list' });
        var binText = el('li', 'ctm-parsons-bin-text', { 'aria-hidden': 'true' }); binText.textContent = '🗑';
        bin.appendChild(binText); bar.appendChild(bin);
      }
      var board = el('div', 'ctm-parsons-board');
      var usedLists = [], columnBoxes = [], headerEls = [], indexEls = [];
      function headText(i) {
        if (spec.headers) return spec.headers[i];
        if (spec.mode === 'proof') return say('usedHeader');
        return String(i + 1);
      }
      function headerEl(text, role, idSuffix) {
        var node = el('div', 'ctm-parsons-head', { id: id + '-' + idSuffix, 'data-role': role });
        render(node, text, role === 'index' ? 'index' : 'header');
        node.setAttribute('data-text', node.getAttribute('data-text') || node.textContent || text);
        return node;
      }
      function spoken(node) {
        var given = node.getAttribute('data-text');
        return (given !== null ? given : node.textContent || '').replace(/\s+/g, ' ').trim();
      }
      function listEl(className, label, extra) {
        var ul = el('ul', 'ctm-parsons-list ' + className, extra || {});
        ul.setAttribute('role', 'list'); ul.setAttribute('aria-label', label);
        return ul;
      }
      var hasIndex = !!spec.index;
      if (hasIndex) {
        var corner = headerEl(spec.index[0], 'index', 'index-0'); corner.classList.add('ctm-parsons-corner'); board.appendChild(corner); indexEls.push(corner);
        if (spec.mode === 'grid') for (var ir = 1; ir <= spec.rows; ir++) { var rowHead = headerEl(spec.index[ir], 'index', 'index-' + ir); board.appendChild(rowHead); indexEls.push(rowHead); }
      }
      for (var c = 0; c < spec.columns; c++) {
        var box = el('div', 'ctm-parsons-column', { 'data-column': String(c) });
        var head = headerEl(headText(c), 'header', 'head-' + c);
        box.appendChild(head); headerEls.push(head);
        var cells = [];
        if (spec.mode === 'grid') {
          for (var r = 0; r < spec.rows; r++) {
            var cell = listEl('ctm-parsons-cell', '', { 'data-col': String(c), 'data-row': String(r) });
            cell.setAttribute('aria-labelledby', head.id + (hasIndex ? ' ' + id + '-index-' + (r + 1) : ''));
            cells.push(cell); box.appendChild(cell);
          }
        } else {
          var list = listEl('ctm-parsons-used', '', { 'data-col': String(c), 'data-row': '0' });
          list.setAttribute('aria-labelledby', head.id);
          cells.push(list); box.appendChild(list);
        }
        usedLists.push(cells); columnBoxes.push(box); board.appendChild(box);
      }
      var availBox = el('div', 'ctm-parsons-column ctm-parsons-available-box');
      var availHead = headerEl(spec.availableHeader === undefined ? say('availableHeader') : spec.availableHeader, 'available', 'head-available');
      var available = listEl('ctm-parsons-available', '', { 'data-list': 'available' });
      available.setAttribute('aria-labelledby', availHead.id);
      availBox.appendChild(availHead); availBox.appendChild(available); board.appendChild(availBox);
      wrap.appendChild(bar); wrap.appendChild(help); wrap.appendChild(board); wrap.appendChild(live);
      container.appendChild(wrap);

      function allLists() { return [].concat.apply([], usedLists).concat([available]); }
      function makeItem(key) {
        var item = byKey[key];
        var li = el('li', 'ctm-parsons-item', { 'data-key': key, tabindex: '-1', role: 'listitem', 'aria-roledescription': say('itemRole'), 'aria-describedby': helpId });
        var body = el('span', 'ctm-parsons-content'); render(body, item.text, 'item'); li.appendChild(body);
        // The words a screen reader gets are read now, before a host typesets the content (MathJax or KaTeX would replace it by glyphs).
        // A host that typesets inside its hook sets `data-text` on the element before it does, and that text is kept.
        li.setAttribute('data-text', spoken(body));
        if (item.label) li.setAttribute('data-label', item.label);
        return li;
      }
      function itemsOf(list) { return Array.prototype.filter.call(list.children, function (n) { return n.classList.contains('ctm-parsons-item'); }); }
      function keysOf(list) { return itemsOf(list).map(function (n) { return n.getAttribute('data-key'); }); }
      function readLive() {
        var used = usedLists.map(function (column) { return column.map(keysOf); });
        return { used: used, available: keysOf(available) };
      }
      function textOf(li) {
        var label = li.getAttribute('data-label');
        var text = label || li.getAttribute('data-text') || li.getAttribute('data-key');
        return text.length > 120 ? text.slice(0, 117) + '...' : text;
      }
      function listName(list) {
        if (list === available) return say('listAvailable');
        var c = Number(list.getAttribute('data-col')), r = Number(list.getAttribute('data-row'));
        var col = headerEls[c].getAttribute('data-text') || say('listColumn', c + 1);
        if (spec.mode === 'grid') {
          var row = hasIndex && indexEls[r + 1] ? indexEls[r + 1].getAttribute('data-text') : say('listRow', r + 1);
          return say('listCell', col, row);
        }
        return spec.columns === 1 && spec.mode === 'proof' ? col : (col || say('listAnswer', c + 1));
      }
      function announce(text) { live.textContent = ''; live.textContent = text; if (options.onAnnounce) options.onAnnounce(text); }
      function refreshAttributes() {
        allLists().forEach(function (list) {
          list.setAttribute('aria-label', listName(list));
          var kids = itemsOf(list);
          kids.forEach(function (li, i) { li.setAttribute('aria-posinset', String(i + 1)); li.setAttribute('aria-setsize', String(kids.length)); });
          list.classList.toggle('ctm-parsons-empty', kids.length === 0);
        });
        var current = wrap.querySelector('.ctm-parsons-item[tabindex="0"]');
        var all = Array.prototype.slice.call(wrap.querySelectorAll('.ctm-parsons-item'));
        all.forEach(function (li) { li.setAttribute('tabindex', '-1'); });
        var focus = current && wrap.contains(current) ? current : all[0];
        if (focus) focus.setAttribute('tabindex', '0');
      }
      function populate(state) {
        allLists().forEach(function (list) { itemsOf(list).forEach(function (n) { list.removeChild(n); }); });
        var placed = Object.create(null);
        state.used.forEach(function (column, c) { column.forEach(function (keys, r) { keys.forEach(function (key) {
          usedLists[c][r].appendChild(makeItem(key)); placed[key] = true; }); }); });
        var rest = spec.clone ? spec.items.map(function (i) { return i.key; }) : state.available.filter(function (k) { return !placed[k]; });
        if (!spec.clone) spec.items.forEach(function (i) { if (!placed[i.key] && rest.indexOf(i.key) < 0) rest.push(i.key); });
        rest.forEach(function (key) { available.appendChild(makeItem(key)); });
        refreshAttributes();
      }

      // --- the answer
      function emptyState() {
        var used = [];
        for (var c = 0; c < spec.columns; c++) { var column = []; for (var r = 0; r < (spec.mode === 'grid' ? spec.rows : 1); r++) column.push([]); used.push(column); }
        return { used: used, available: spec.items.map(function (i) { return i.key; }) };
      }
      function now() { var t = Math.floor(Date.now() / 1000); lastTs = Math.max(lastTs, t); return lastTs; }
      function record(kind) {
        var live = readLive(), head = history[0];
        if (head && JSON.stringify([head.used, head.available]) === JSON.stringify([live.used, live.available])) return false;
        history.unshift({ used: live.used, available: live.available, ts: now() });
        while (history.length > 1 && (history.length > LIMITS.states || stateJSON(history).length > LIMITS.chars)) history.pop();
        return true;
      }
      function read() {
        alive();
        var states = spec.log ? history : history.slice(0, 1);
        var head = history[0];
        return { type: 'parsons', mode: spec.mode, columns: spec.columns, rows: spec.rows, clone: spec.clone, used: head.used, available: head.available,
          ts: head.ts, json: stateJSON(states) };
      }
      function setStatus(state) {
        alive(); state = state || {};
        var allowed = ['correct', 'partial', 'incorrect', 'invalid', 'error'];
        if (state.status !== undefined && state.status !== '' && allowed.indexOf(state.status) < 0) fail('invalid presentation status');
        allowed.forEach(function (s) { wrap.classList.remove('ctm-parsons-' + s); });
        if (state.status) wrap.classList.add('ctm-parsons-' + state.status);
        if (state.items) Array.prototype.forEach.call(wrap.querySelectorAll('.ctm-parsons-item'), function (li) {
          var s = state.items[li.getAttribute('data-key')];
          allowed.forEach(function (name) { li.classList.remove('ctm-parsons-' + name); });
          if (s !== undefined) { if (allowed.indexOf(s) < 0) fail('invalid presentation status'); li.classList.add('ctm-parsons-' + s); }
        });
        if (state.readonly !== undefined) setReadonly(!!state.readonly);
      }
      function setReadonly(flag) {
        spec.readonly = flag; wrap.toggleAttribute('data-readonly', flag);
        sortables.forEach(function (s) { s.option('disabled', flag); });
        if (flag) cancelGrab(true);
        if (flag) announce(say('readonly'));
      }
      function notify(kind) {
        if (suppress) return;
        var changed = record(kind);
        refreshAttributes(); layout();
        if (changed && options.onChange) options.onChange({ kind: kind, value: read() });
      }
      function schedule(kind) {
        if (pending) return; pending = true;
        Promise.resolve().then(function () { pending = false; if (!destroyed) notify(kind); });
      }
      function write(value) {
        alive();
        var text = typeof value === 'string' ? value : JSON.stringify(value);
        var parsed = parseAnswer(text, { keys: spec.items.map(function (i) { return i.key; }), columns: spec.columns, rows: spec.rows, clone: spec.clone, log: true, maxChars: LIMITS.chars });
        cancelGrab(true);
        var states = parsed.states, newest = states[0];
        suppress = true; populate(newest); suppress = false;
        var shown = readLive();
        history = spec.log ? states.slice() : [newest];
        history[0] = { used: shown.used, available: shown.available, ts: newest.ts };
        lastTs = Math.max(lastTs, newest.ts);
        refreshAttributes(); layout();
        if (options.onChange) options.onChange({ kind: 'write', value: read() });
      }
      function reset() {
        alive(); cancelGrab(true);
        suppress = true; populate(initial); suppress = false;
        history = [{ used: initial.used, available: initial.available, ts: now() }];
        layout(); if (options.onChange) options.onChange({ kind: 'reset', value: read() });
      }

      // --- layout: where the cells sit when the lists are vertical (col) or horizontal (row)
      function at(node, column, row, spanColumns, spanRows) {
        node.style.gridColumn = spanColumns ? column + ' / span ' + spanColumns : String(column);
        node.style.gridRow = spanRows ? row + ' / span ' + spanRows : String(row);
      }
      function layout() {
        wrap.setAttribute('data-orientation', orientation);
        var col = orientation === 'col', off = hasIndex ? 1 : 0, C = spec.columns, R = spec.rows;
        if (spec.mode === 'grid') {
          indexEls.forEach(function (node, i) { if (i === 0) at(node, 1, 1); else if (col) at(node, 1, i + 1); else at(node, i + 1, 1); });
          headerEls.forEach(function (head, c) { if (col) at(head, c + 1 + off, 1); else at(head, 1, c + 1 + off); });
          usedLists.forEach(function (cells, c) { cells.forEach(function (cell, r) { if (col) at(cell, c + 1 + off, r + 2); else at(cell, r + 2, c + 1 + off); }); });
          if (col) { at(availHead, C + 1 + off, 1); at(available, C + 1 + off, 2, 0, R); } else { at(availHead, 1, C + 1 + off); at(available, 2, C + 1 + off, R, 0); }
        } else {
          columnBoxes.forEach(function (box, c) { if (col) at(box, c + 1, 1); else at(box, 1, c + 2); });
          if (col) at(availBox, C + 1, 1); else at(availBox, 1, 1);
        }
      }

      // --- Sortable
      var groupName = id;
      function groupFor(list) {
        if (list === available) return spec.clone ? { name: groupName, pull: 'clone', put: false } : { name: groupName, pull: true, put: true };
        if (spec.mode === 'grid') return { name: groupName, pull: true, put: function (to) { return itemsOf(to.el).length < 1; } };
        return { name: groupName, pull: true, put: true };
      }
      function makeSortable(list) {
        var instance = Sortable.create(list, { group: groupFor(list), animation: options.animation === undefined ? 80 : options.animation, draggable: '.ctm-parsons-item',
          ghostClass: 'ctm-parsons-ghost', chosenClass: 'ctm-parsons-chosen', dragClass: 'ctm-parsons-drag', forceFallback: options.forceFallback !== false,
          fallbackTolerance: 3, delayOnTouchOnly: true, delay: 120, touchStartThreshold: 4, sort: !(spec.clone && list === available), disabled: spec.readonly,
          revertClone: true, onStart: function () { cancelGrab(true); wrap.classList.add('ctm-parsons-dragging'); },
          onEnd: function () { wrap.classList.remove('ctm-parsons-dragging'); schedule('drag'); },
          onSort: function () { schedule('drag'); }, onAdd: function () { schedule('drag'); }, onRemove: function () { schedule('drag'); } });
        sortables.push(instance);
      }
      allLists().forEach(makeSortable);
      if (bin) sortables.push(Sortable.create(bin, { group: { name: groupName, pull: false, put: function () { return !spec.readonly; } }, draggable: '.ctm-parsons-item',
        onAdd: function (event) { if (event.item.parentNode) event.item.parentNode.removeChild(event.item); schedule('drag'); } }));

      // --- the keyboard
      function itemOf(node) { var li = node && node.closest ? node.closest('.ctm-parsons-item') : null; return li && wrap.contains(li) ? li : null; }
      // The stops of the left and right (col) or up and down (row) keys, in the order they appear: a grid column is one stop.
      function sequence() {
        var used = usedLists.map(function (column) { return column; });
        return orientation === 'col' ? used.concat([[available]]) : [[available]].concat(used);
      }
      function describe(li, kind) {
        var list = li.parentNode, items = itemsOf(list);
        return say(kind, textOf(li), listName(list), items.indexOf(li) + 1, items.length);
      }
      function focusItem(li) {
        Array.prototype.forEach.call(wrap.querySelectorAll('.ctm-parsons-item[tabindex="0"]'), function (n) { n.setAttribute('tabindex', '-1'); });
        li.setAttribute('tabindex', '0'); li.focus();
      }
      function startGrab(li) {
        if (spec.readonly) { announce(say('readonly')); return; }
        var list = li.parentNode, from = { list: list, index: itemsOf(list).indexOf(li), li: li, copy: false };
        if (spec.clone && list === available) {
          var copy = makeItem(li.getAttribute('data-key')), target = firstWithRoom();
          if (!target) { announce(say('listFull', listName(usedLists[0][0]))); return; }
          target.appendChild(copy); li = copy; from = { list: null, index: -1, li: copy, copy: true };
          announce(say('copied', textOf(copy), listName(target))); refreshAttributes();
        } else announce(describe(li, 'grabbed'));
        grab = from; li.setAttribute('data-grabbed', 'true'); wrap.classList.add('ctm-parsons-grabbing'); focusItem(li);
      }
      function firstWithRoom() {
        var all = [].concat.apply([], usedLists);
        for (var i = 0; i < all.length; i++) if (spec.mode !== 'grid' || itemsOf(all[i]).length < 1) return all[i];
        return null;
      }
      function endGrab() {
        if (!grab) return; grab.li.removeAttribute('data-grabbed'); wrap.classList.remove('ctm-parsons-grabbing'); grab = null;
      }
      function cancelGrab(silent) {
        if (!grab) return;
        var g = grab, li = g.li; endGrab();
        if (g.copy) { var next = li.nextElementSibling || li.previousElementSibling; if (li.parentNode) li.parentNode.removeChild(li); schedule('key'); if (!silent) announce(say('removed', textOf(li))); if (next && next.classList) focusItem(next); return; }
        if (g.list && li.parentNode !== g.list || (g.list && itemsOf(g.list).indexOf(li) !== g.index)) {
          var siblings = itemsOf(g.list);
          if (g.index >= siblings.length) g.list.appendChild(li); else g.list.insertBefore(li, siblings[g.index]);
          schedule('key');
        }
        if (!silent) announce(say('cancelled', textOf(li), listName(g.list)));
        focusItem(li);
      }
      function dropGrab() {
        if (!grab) return; var li = grab.li; endGrab();
        announce(describe(li, 'dropped')); schedule('key'); focusItem(li);
      }
      function insertAt(list, li, index) {
        var kids = itemsOf(list).filter(function (n) { return n !== li; });
        if (index >= kids.length) list.appendChild(li); else list.insertBefore(li, kids[index]);
      }
      function along(li, delta) {
        var list = li.parentNode, kids = itemsOf(list), index = kids.indexOf(li), target = index + delta;
        if (spec.mode === 'grid' && list !== available) {
          var c = Number(list.getAttribute('data-col')), r = Number(list.getAttribute('data-row')), next = usedLists[c][r + delta];
          if (!next) { announce(say(delta < 0 ? 'firstPosition' : 'lastPosition')); return false; }
          var other = itemsOf(next)[0];
          if (other) { list.appendChild(other); }
          next.appendChild(li); announce(describe(li, 'moved')); return true;
        }
        if (target < 0) { announce(say('firstPosition')); return false; }
        if (target >= kids.length) { announce(say('lastPosition')); return false; }
        insertAt(list, li, target); announce(describe(li, 'moved')); return true;
      }
      function across(li, delta) {
        var seq = sequence(), list = li.parentNode, at = -1;
        seq.forEach(function (group, i) { if (group.indexOf(list) >= 0) at = i; });
        var group = seq[at + delta];
        if (at < 0 || !group) { announce(say('noNeighbour')); return false; }
        var kids = itemsOf(list), index = list === available ? Infinity : Math.max(kids.indexOf(li), 0);
        var target;
        if (group.length === 1) target = group[0];
        else {
          var row = list === available ? 0 : Number(list.getAttribute('data-row'));
          var order = [];
          for (var d = 0; d < group.length; d++) { if (row + d < group.length) order.push(group[row + d]); if (d && row - d >= 0) order.push(group[row - d]); }
          target = order.filter(function (cell) { return itemsOf(cell).length < 1; })[0];
          if (!target) { announce(say('listFull', listName(group[0]))); return false; }
        }
        if (spec.mode === 'grid' && target !== available && itemsOf(target).length) { announce(say('cellTaken')); return false; }
        insertAt(target, li, spec.mode === 'grid' ? 0 : Math.min(index, itemsOf(target).length));
        announce(describe(li, 'moved')); return true;
      }
      function focusMove(li, key) {
        var order = Array.prototype.slice.call(wrap.querySelectorAll('.ctm-parsons-board .ctm-parsons-item')), at = order.indexOf(li);
        if (at < 0) return;
        var vertical = orientation === 'col' ? (key === 'ArrowUp' || key === 'ArrowDown') : (key === 'ArrowLeft' || key === 'ArrowRight');
        var step = (key === 'ArrowUp' || key === 'ArrowLeft') ? -1 : 1, list = li.parentNode, next = null;
        if (vertical) { var kids = itemsOf(list); next = kids[kids.indexOf(li) + step] || null; }
        else {
          var seq = sequence(), pos = -1; seq.forEach(function (g, i) { if (g.indexOf(list) >= 0) pos = i; });
          for (var i = pos + step; !next && seq[i]; i += step) {
            var cells = seq[i]; var hit = null;
            for (var j = 0; j < cells.length && !hit; j++) hit = itemsOf(cells[j])[0] || null;
            next = hit;
          }
        }
        if (next) focusItem(next);
      }
      function onKey(event) {
        if (spec.readonly && !grab) return;
        var li = grab ? grab.li : itemOf(event.target);
        if (!li || event.altKey || event.ctrlKey || event.metaKey) return;
        var key = event.key, arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        if (key === ' ' || key === 'Spacebar' || key === 'Enter') {
          event.preventDefault();
          if (grab) dropGrab(); else startGrab(li);
        } else if (key === 'Escape') {
          if (grab) { event.preventDefault(); cancelGrab(false); }
        } else if (key === 'Delete' || key === 'Backspace') {
          event.preventDefault();
          var list = li.parentNode;
          if (list === available) { announce(say('nothingHere')); return; }
          var neighbours = itemsOf(list), at = neighbours.indexOf(li), after = neighbours[at + 1] || neighbours[at - 1] || null;
          endGrab();
          if (spec.clone) { list.removeChild(li); announce(say('removed', textOf(li))); }
          else { available.appendChild(li); announce(say('returned', textOf(li))); }
          schedule('key'); refreshAttributes(); focusItem(after || (spec.clone ? available.querySelector('.ctm-parsons-item') : li));
        } else if (arrows.indexOf(key) >= 0) {
          event.preventDefault();
          if (!grab) { focusMove(li, key); return; }
          var alongAxis = orientation === 'col' ? (key === 'ArrowUp' || key === 'ArrowDown') : (key === 'ArrowLeft' || key === 'ArrowRight');
          var delta = (key === 'ArrowUp' || key === 'ArrowLeft') ? -1 : 1, moved = alongAxis ? along(li, delta) : across(li, delta);
          if (moved) { schedule('key'); refreshAttributes(); focusItem(li); }
        }
      }
      listen(wrap, 'keydown', onKey);
      listen(wrap, 'focusout', function (event) { if (grab && !wrap.contains(event.relatedTarget) && event.relatedTarget !== null) cancelGrab(false); });
      listen(wrap, 'focusin', function (event) { var li = itemOf(event.target); if (li && !li.closest('.ctm-parsons-bin')) { Array.prototype.forEach.call(wrap.querySelectorAll('.ctm-parsons-item[tabindex="0"]'), function (n) { n.setAttribute('tabindex', '-1'); }); li.setAttribute('tabindex', '0'); } });
      listen(flip, 'click', function () { orientation = orientation === 'col' ? 'row' : 'col'; layout(); announce(say(orientation === 'col' ? 'layoutVertical' : 'layoutHorizontal')); });
      if (clear) listen(clear, 'click', function () {
        if (spec.readonly) return;
        var any = false;
        usedLists.forEach(function (column) { column.forEach(function (cell) { itemsOf(cell).forEach(function (n) { cell.removeChild(n); any = true; }); }); });
        endGrab(); if (any) { announce(say('clearedAll')); schedule('key'); }
      });

      // --- start
      var initial = emptyState();
      if (spec.initial !== undefined && spec.initial !== null) {
        var parsedInitial = parseAnswer(typeof spec.initial === 'string' ? spec.initial : JSON.stringify(spec.initial), { keys: spec.items.map(function (i) { return i.key; }), columns: spec.columns, rows: spec.rows, clone: spec.clone, log: false });
        initial = parsedInitial.states[0];
      }
      populate(initial); layout();
      history = [{ used: initial.used, available: initial.available, ts: now() }];
      var api = { read: read, write: write, reset: reset, setState: setStatus, setReadonly: setReadonly, focus: function () { alive(); var item = wrap.querySelector('.ctm-parsons-item[tabindex="0"]'); (item || wrap).focus(); },
        flip: function () { alive(); flip.click(); },
        element: wrap, mode: spec.mode, keys: spec.items.map(function (i) { return i.key; }),
        destroy: function () {
          if (destroyed) return; destroyed = true; listeners.forEach(function (remove) { remove(); });
          sortables.forEach(function (s) { try { s.destroy(); } catch (error) { /* already gone */ } });
          container.textContent = ''; delete container.parsonsInput;
        } };
      container.parsonsInput = api;
      return api;
    }
    return { mount: mount, render: mount };
  }

  root.ParsonsInput = { version: VERSION, create: create, parseAnswer: parseAnswer, strictParse: strictParse, normalizeSpec: normalizeSpec, stateJSON: stateJSON, limits: LIMITS };
  if (typeof module === 'object' && module && module.exports) module.exports = root.ParsonsInput;
})(typeof window !== 'undefined' ? window : globalThis);
