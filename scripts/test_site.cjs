// Checks that every local link, image, script and style exists, and that each file is requested
// with one ?v= everywhere (two versions mean visitors can mix old and new code).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const files = fs.readdirSync(root).filter((name) => /\.(html|css|js)$/.test(name));
const patterns = {
    '.html': [/\s(?:href|src)="([^"]*)"/g],
    '.css': [/url\(["']?([^"')]+)["']?\)/g],
    '.js': [/(?:import|fetch|loadScript)\(['"]([^'"]+)['"]/g, /['"]([\w-]+\.html(?:#[\w-]+)?)['"]/g],
};
const versions = {};
let checked = 0;

for (const file of files) {
    const text = read(file);
    for (const pattern of patterns[path.extname(file)]) {
        for (const [, link] of text.matchAll(pattern)) {
            if (/^(\w+:|\/\/|%23)/.test(link)) continue; // another site, or inside a data: image
            const [, name, version = '', hash] = link.match(/^\.?\/?([^?#]*)(\?[^#]*)?(?:#(.*))?$/);
            const target = name || (link.startsWith('#') ? file : 'index.html');
            assert.ok(fs.existsSync(path.join(root, target)), `${file}: ${link} doesn't exist`);
            if (hash && /\.(html|svg)$/.test(target)) assert.ok(read(target).includes(`id="${hash}"`), `${file}: nothing has the id in ${link}`);
            if (/\.(css|js|svg|woff2)$/.test(target)) ((versions[target] ??= {})[version] ??= []).push(file);
            checked++;
        }
    }
}
for (const [target, used] of Object.entries(versions)) {
    assert.equal(Object.keys(used).length, 1, `${target} is requested with different versions: ${JSON.stringify(used)}`);
}
assert.ok(checked > 100, 'the patterns stopped finding links');
console.log(`Site checks passed (${checked} local links, one version per file).`);
