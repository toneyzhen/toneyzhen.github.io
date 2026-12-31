// Browser regression suite. Needs Chrome and: npm install --no-save puppeteer-core@26
// Run node scripts/test_navigation.cjs with CHROME_PATH set for nonstandard installations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

const root = path.resolve(__dirname, '..');
const types = {html:'text/html', js:'text/javascript', mjs:'text/javascript', css:'text/css',
    svg:'image/svg+xml', json:'application/json', pdf:'application/pdf', webp:'image/webp', woff2:'font/woff2'};
const server = http.createServer((req,res) => {
    const name = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html';
    const file = path.resolve(root,name);
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    fs.readFile(file,(err,data) => {
        res.writeHead(err ? 404 : 200, {'Content-Type':types[name.split('.').pop()] || 'application/octet-stream'});
        res.end(data);
    });
});
async function run() {
    const browser = await puppeteer.launch(process.env.CHROME_PATH
        ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
    try {
        await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
        const url = 'http://127.0.0.1:' + server.address().port + '/';
        const p = await browser.newPage();
        p.setDefaultTimeout(8000);
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        const visit = suffix => p.goto(url + suffix);
        const focused = selector => p.waitForFunction(s => document.activeElement.matches(s), {}, selector);
        const loaded = () => p.waitForFunction(() => matchMedia('(max-width:899px)').matches
            ? document.querySelectorAll('.demo-toggle').length === 3
            : document.querySelectorAll('.demo-walk').length === 3);
        const aligned = id => p.waitForFunction(id => {
            const el = document.getElementById(id);
            const y = el.getBoundingClientRect().top;
            return y >= 0 && y < innerHeight / 3 && el.offsetHeight > 0;
        }, {}, id);

        for (const width of [390,1280]) {
            await p.setViewport({width, height:844, isMobile:width<500, hasTouch:width<500});
            for (const id of ['project-rf','project-vlm','project-fabflix','experience','about','contact']) {
                await visit('index.html#' + id);
                await loaded();
                await aligned(id);
                assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
                await visit('');
            }
            // Content that loads mid-scroll must not cut the glide short with a jump.
            const steps = await p.evaluate(async () => {
                const seen = [];
                document.querySelector('#navMenu a[href="#contact"]').click();
                for (const start = performance.now(); performance.now() - start < 2500;) {
                    await new Promise(requestAnimationFrame);
                    if (seen.length === 5) document.querySelector('#about').style.paddingTop = '150px';
                    seen.push(scrollY);
                }
                return seen;
            });
            assert.ok(new Set(steps).size > 15, 'section scroll jumped: ' + [...new Set(steps)]);
            await aligned('contact');
            await visit('');
            await p.click('#commands');
            for (const term of ['Python','memory','VLM','RF','UCI','LinkedIn','ToneyHQ','chess','books','music','cabin','r\u00e9sum\u00e9','proejcts']) {
                assert.ok(await p.$eval('#query',(input,term) => {
                    input.value = term;
                    input.dispatchEvent(new Event('input'));
                    return document.querySelector('#results').childElementCount;
                },term),term);
            }
            await p.keyboard.press('Escape');
            await focused('#commands');
            await p.click('#commands');
            await p.keyboard.type('contact');
            await p.keyboard.press('Enter');
            await loaded();
            await aligned('contact');
        }
        await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
        await visit('');
        await p.click('#navToggle');
        await p.keyboard.press('Tab');
        await p.keyboard.press('Escape');
        await focused('#navToggle');
        await p.click('.quick-resume');
        await p.waitForSelector('.resume-text h3');
        assert.ok(await p.evaluate(() => document.querySelector('.resume-close').getBoundingClientRect().bottom <
            document.querySelector('#resumeMode').getBoundingClientRect().top));
        await p.click('#resumeMode');
        await p.waitForSelector('.resume-page canvas');
        await p.click('.resume-close');
        await focused('.quick-resume');

        await visit('#projects');
        await loaded();
        const open = async id => {
            await p.click('#project-' + id + ' .case-link');
            await p.waitForFunction(() => document.querySelector('#reader[open]:not([aria-busy]) iframe')?.contentDocument?.querySelector('.case-link'));
        };
        await open('rf');
        await p.goBack();
        await focused('#project-rf .case-link');
        await p.waitForSelector('#reader iframe', {hidden:true});
        assert.equal(p.url(),url+'#projects');
        // Reloading keeps the open study, and closing it afterwards doesn't bring it back.
        await open('rf');
        await p.reload();
        await p.waitForSelector('#reader[open]:not([aria-busy]) iframe');
        await p.click('#reader .viewer-bar button');
        await p.waitForFunction(() => !history.state?.reader);
        await open('vlm');
        await p.click('#reader .viewer-bar button');
        await p.waitForFunction(() => !history.state?.reader);
        await p.evaluate(() => new Promise(done => setTimeout(done, 300)));
        assert.equal(await p.$eval('#reader', el => el.open), false);
        for (const [id,label] of [['rf','Hide a plot'],['fabflix','Try the search'],['vlm','How it works']]) {
            console.log('Checking return from', id);
            await open(id);
            await p.frames()[1].evaluate(() => document.querySelector('.case-link').click());
            await focused('#project-' + id + ' .demo-tabs button[aria-pressed=true]').catch(async err => {
                console.error(await p.evaluate(() => [document.activeElement.outerHTML.slice(0,120),location.href,history.state,document.querySelector('#reader').open]),errors);
                throw err;
            });
            assert.equal(await p.evaluate(() => document.activeElement.innerText),label);
        }
        await visit('fabflix.html');
        await p.click('.case-link');
        await focused('#project-fabflix .demo-tabs button[aria-pressed=true]');
        await p.waitForFunction(() => {
            const y = document.activeElement.getBoundingClientRect().top;
            return y >= document.querySelector('header').offsetHeight && y < innerHeight;
        });
        await visit('vlm.html#lab');
        await p.focus('.choices button');
        await p.keyboard.press('Enter');
        await focused('.choices button');
        await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
        await visit('#projects');
        await loaded();
        assert.equal(await p.$$eval('.demo-walk', nodes => nodes.length), 0);
        await p.click('#project-rf .demo-toggle');
        await p.waitForSelector('#demo-rf .demo-walk');
        assert.ok(await p.evaluate(() => [...document.querySelectorAll('.demo-walk input')].every(e=>e.value===e.max)));
        await visit('');
        await p.click('#commands');
        await p.type('#query','chess');
        await p.keyboard.press('Enter');
        await focused('#roomInfo');
        assert.ok(await p.$eval('#puzzle', el => !el.hidden));
        await p.click('.chess [title="g7"]');
        assert.match(await p.$eval('#answer', el => el.innerText), /Mate!/);
        // The cabin is loaded now, so its own link handler has to move the focus.
        await p.click('#commands');
        await p.type('#query','record player');
        await p.keyboard.press('Enter');
        await focused('#roomInfo');
        assert.ok(await p.$eval('#musicCard', el => !el.hidden));
        await p.click('#commands');
        await p.mouse.click(3, 840);
        await p.waitForSelector('#explorer:not([open])');
        await p.click('#roomTabs [data-object=globe]');
        await p.waitForSelector('#placePicker:enabled');
        await p.select('#placePicker','California');
        assert.match(await p.$eval('#globeSelected', el => el.innerText), /California/);
        await p.click('#resetGlobe');
        assert.equal(await p.$eval('#placePicker', el => el.value), '');
        assert.match(await p.$eval('#globeSelected', el => el.innerText), /Drag to spin/);
        await p.click('#roomTabs [data-object=books]');
        await p.waitForSelector('#bookPicker option[value="0"]');
        await p.select('#bookPicker', '0');
        assert.ok(await p.$eval('#bookTitle', el => el.innerText.trim().length > 0 && el.offsetWidth > 0));
        // Reaching the last book disables Next; the keyboard has to keep working.
        await p.focus('#bookNext');
        while (await p.$eval('#bookNext', el => !el.disabled)) await p.keyboard.press('Enter');
        await focused('#bookPrev');
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => document.getElementById('bookDetail').hidden);
        await p.setJavaScriptEnabled(false);
        await visit('');
        assert.ok(await p.$eval('#navMenu',el=>el.offsetHeight>0));
        assert.deepEqual(errors,[]);
        console.log('Navigation and accessibility regression checks passed.');
    } finally {
        await browser.close();
        server.close();
    }
}
run().catch(error => { console.error(error); process.exitCode=1; });
