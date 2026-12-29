const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');

function setup(t) {
  const {window: w} = new JSDOM('<body/>', {runScripts: 'outside-only'});
  t.after(() => w.close());
  w.eval(fs.readFileSync(require.resolve('../_extensions/ctm-libs/runtime/file-picker.js'), 'utf8'));
  return w;
}

test('synchronous dialog with a fresh input each time, preserves Files in order', async t => {
  const w = setup(t);
  const files = [new w.File([], 'b.csv'), new w.File([], 'a.csv')];
  let previous, input;
  w.HTMLInputElement.prototype.showPicker = function () { input = this; };
  for (let i = 0; i < 2; i++) {
    const result = w.CTMFilePicker.pick({multiple: true, accept: '.csv'});
    assert.notEqual(input, previous);
    assert.ok(input.isConnected && input.multiple);
    assert.equal(input.accept, '.csv');
    Object.defineProperty(input, 'files', {value: files});
    input.dispatchEvent(new w.Event('change'));
    const selected = await result;
    assert.equal(selected[0], files[0]);
    assert.equal(selected[1], files[1]);
    assert.ok(!input.isConnected && !input.onchange && !input.oncancel && !input.onerror);
    previous = input;
  }
});

test('default single file, empty selection, cancellation and errors', async t => {
  const w = setup(t);
  const proto = w.HTMLInputElement.prototype;
  proto.showPicker = undefined;
  for (const event of ['cancel', 'change', 'error']) {
    proto.click = function () {
      assert.equal(this.accept, '');
      assert.equal(this.multiple, false);
      this.dispatchEvent(new w.Event(event));
    };
    const result = w.CTMFilePicker.pick();
    if (event === 'error') await assert.rejects(result, /file picker/);
    else assert.equal((await result).length, 0);
    assert.equal(w.document.querySelector('input'), null);
  }
  proto.showPicker = () => { throw new Error('blocked'); };
  await assert.rejects(w.CTMFilePicker.pick(), /blocked/);
  assert.equal(w.document.querySelector('input'), null);
});
