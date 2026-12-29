// Check the compact card's accounting and text without starting a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'expedition.js'), 'utf8');
const start = source.indexOf('    function fmtTokens(');
const end = source.indexOf('    /*', source.indexOf('    function renderTokens(', start));
const nodes = Object.fromEntries(['tokenTotal', 'tokenBreakdown', 'tokenMeta', 'tokenCard']
    .map((id) => [id, { textContent: '', title: '', hidden: true }]));
const context = { $: (id) => nodes[id] };
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);

context.renderTokens({
    series: [{ key: 'claude', label: 'Claude Code' }, { key: 'codex', label: 'Codex' }],
    totals: { claude: 9000000, codex: 8000000 },
    past_month: { days: 30, totals: { claude: 1000000, codex: 500000 } },
    since: '2026-01-02', updated: '2026-11-29',
});
assert.equal(nodes.tokenTotal.textContent, '1.5M');
assert.equal(nodes.tokenBreakdown.textContent, 'Claude Code: 1M · Codex: 500k');
assert.match(nodes.tokenTotal.title, /excluding cached input reads/);
assert.equal(nodes.tokenCard.hidden, false);

nodes.tokenCard.hidden = true;
context.renderTokens({ series: [], totals: {} });
assert.equal(nodes.tokenCard.hidden, true);

context.renderTokens({ series: [{ key: 'claude', label: 'Claude Code' }], past_month: { days: 30, totals: { claude: 0 } } });
assert.equal(nodes.tokenTotal.textContent, '0');
assert.equal(nodes.tokenCard.hidden, false);

const markup = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
assert.match(markup, /tokens used in the past month/);
assert.doesNotMatch(markup, /tokenSince/);

// The real export changes daily, and a tool drops out of it when it isn't used
const real = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'tokens.json'), 'utf8'));
context.renderTokens(real);
for (const { label } of real.series) assert.ok(nodes.tokenBreakdown.textContent.includes(label), label);
console.log('Token card checks passed (monthly total, tool breakdown, zero usage, real export).');
