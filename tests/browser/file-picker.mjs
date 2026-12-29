// Run with Playwright installed. No Quarto, Python or server.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import * as playwright from 'playwright';

const script = fileURLToPath(new URL('../../_extensions/ctm-libs/runtime/file-picker.js', import.meta.url));
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['chromium']) {
  const browser = await playwright[name].launch(name === 'chromium' && process.env.CHROMIUM_PATH
    ? {executablePath: process.env.CHROMIUM_PATH} : {});
  try {
    const page = await browser.newPage();
    await page.setContent('<button>Open</button>');
    await page.addScriptTag({path: script});
    await page.evaluate(() => {
      document.querySelector('button').onclick = () => {
        window.result = CTMFilePicker.pick({accept: '.py,text/plain', multiple: false})
          .then(files => files.map(file => file.name));
      };
    });
    for (const action of ['cancel', 'choose', 'choose', 'empty']) {
      const pending = page.waitForEvent('filechooser');
      await page.click('button');
      const chooser = await pending;
      assert.equal(chooser.isMultiple(), false);
      assert.equal(await chooser.element().getAttribute('accept'), '.py,text/plain');
      if (action === 'cancel') await chooser.element().dispatchEvent('cancel');
      else await chooser.setFiles(action === 'empty' ? [] :
        [{name: 'lesson.py', mimeType: 'text/plain', buffer: Buffer.from('print(42)')}]);
      assert.deepEqual(await page.evaluate(() => window.result), action === 'choose' ? ['lesson.py'] : []);
      assert.equal(await page.locator('input').count(), 0);
    }
    console.log(name, browser.version(), 'picker passed');
  } finally {
    await browser.close();
  }
}
