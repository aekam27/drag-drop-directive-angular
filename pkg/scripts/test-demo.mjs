// Feed real file and directory paths through Chrome's drag-and-drop machinery.
// The only files used here are generated in a fresh temporary directory.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const demo = resolve(process.argv[2] ?? 'dist/drag-drop-demo.html');
const root = mkdtempSync(join(tmpdir(), 'drop-demo-'));
const folder = join(root, 'Records');
const loose = join(root, 'Loose file.txt');
const expected = new Set();
mkdirSync(join(folder, 'Archive'), { recursive: true });
writeFileSync(loose, 'outside');
for (let i = 0; i < 126; i++) {
    const filename = 'report-' + i + '.txt';
    writeFileSync(join(folder, filename), String(i));
    expected.add('Records/' + filename);
}
writeFileSync(join(folder, 'Archive', 'report-1.txt'), 'nested');
expected.add('Records/Archive/report-1.txt');

const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(readFileSync(demo));
});
let browser;
const errors = [];

async function exercise(offline) {
    const page = await browser.newPage({ viewport: { width: 1152, height: 880 }, offline });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
        if (!request.isNavigationRequest()) errors.push('Unexpected request ' + request.url());
    });
    page.setDefaultTimeout(12000);
    if (!offline) {
        // Exercise the older browser API on a normal origin with real directory entries.
        await page.addInitScript(() => {
            Object.defineProperty(DataTransferItem.prototype, 'getAsFileSystemHandle', {
                value: undefined,
            });
        });
    }
    await page.goto(offline ? pathToFileURL(demo).href : 'http://127.0.0.1:' + server.address().port);
    const paths = page.locator('.path');
    const button = (name) => page.getByRole('button', { name, exact: true });
    const choose = async (name, path) => {
        const chooser = page.waitForEvent('filechooser');
        await button(name).click();
        await (await chooser).setFiles(path);
    };
    const clear = async () => {
        await button('Clear all').click();
        await paths.first().waitFor({ state: 'detached' });
    };
    const screenshot = async (name) => {
        if (process.env.DEMO_SCREENSHOTS && offline) {
            mkdirSync(process.env.DEMO_SCREENSHOTS, { recursive: true });
            await page.screenshot({ path: join(process.env.DEMO_SCREENSHOTS, name + '.png') });
        }
    };
    await page.getByRole('heading', { name: 'Drop files or folders here' }).waitFor();
    await screenshot('desktop');
    await button('Try sample files').focus();
    await page.keyboard.press('Enter');
    await paths.nth(2).waitFor();
    assert.equal(await paths.count(), 3);
    await button('Remove Colors.csv').click();
    await paths.nth(2).waitFor({ state: 'detached' });
    assert.deepEqual(await paths.allTextContents(), ['Field notes.txt', 'Readme.md']);
    await clear();

    const session = await page.context().newCDPSession(page);
    const drop = async (files) => {
        const box = await page.locator('.zone').boundingBox();
        for (const type of ['dragEnter', 'dragOver', 'drop']) {
            await session.send('Input.dispatchDragEvent', {
                type,
                x: box.x + 24,
                y: box.y + 24,
                data: { items: [], files, dragOperationsMask: 1 },
            });
        }
    };
    const toggle = page.getByRole('switch');
    await toggle.click();
    await page.locator('[role=switch][aria-checked=false]').waitFor();
    assert.ok(await button('Choose files').isDisabled());
    await drop([loose]);
    await toggle.click();
    await page.locator('[role=switch][aria-checked=true]').waitFor();
    assert.equal(await paths.count(), 0);
    await drop([folder, loose]);
    await paths.nth(127).waitFor();
    assert.equal(await paths.count(), 128);
    assert.deepEqual(new Set(await paths.allTextContents()), new Set([...expected, 'Loose file.txt']));
    assert.equal(await page.getByRole('alert').count(), 0);
    assert.equal(
        await page.locator('.files li').filter({ hasText: 'Archive/' }).locator('.size').innerText(),
        '6 B'
    );
    for (const width of [390, 320, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        if (width === 390) await screenshot('mobile');
    }
    await clear();
    await choose('Choose files', loose);
    await paths.first().waitFor();
    assert.deepEqual(await paths.allTextContents(), ['Loose file.txt']);
    await clear();
    await choose('Choose folder', folder);
    await paths.nth(126).waitFor();
    assert.deepEqual(new Set(await paths.allTextContents()), expected);
    await clear();
    assert.equal(await paths.count(), 0);
    await page.close();
    console.log(
        'PASS',
        offline ? 'offline HTML' : 'legacy directory API',
        '128 mixed files, folder picker, keyboard, pause, remove, clear and four widths'
    );
}

try {
    browser = await chromium.launch(
        process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }
    );
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await exercise(true);
    await exercise(false);
    assert.deepEqual(errors, []);
} finally {
    server.close();
    await browser?.close();
    rmSync(root, { recursive: true, force: true });
}
