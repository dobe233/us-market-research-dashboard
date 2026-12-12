import assert from 'node:assert/strict';
import test from 'node:test';
import Market from './market.js';
const head = 'date,symbol,close,volume\n';
test('example: missing observations are not carried forward or counted as zero', () => {
  const rows = Market.parse(Market.exampleCsv);
  assert.equal(rows.length, 27);
  const both = Market.compare(rows, ['DEMOA','DEMOB'], 20);
  assert.deepEqual(both.slice(0,3).map(p => p.date), ['2026-01-05','2026-01-07','2026-01-08']);
  assert.deepEqual(both.at(-1).values, [105,95]);
  assert.equal(both.at(-1).mean,100);
  assert.equal(both.length,13);
  assert.equal(both.at(-2).values[0].toFixed(2),'110.00');
  assert.equal(Market.compare(rows, ['DEMOA'], 20).length,14);
  assert.equal(Market.compare(rows, ['DEMOB'], 20).length,13);
});
test('aligns dates; equal initial weights; no filling', () => {
  const rows = Market.parse(head + '2026-01-05,AAA,20,6\n2026-01-02,AAA,10,3\n2026-01-02,BBB,20,1\n2026-01-06,AAA,20,9\n2026-01-06,BBB,10,7');
  assert.deepEqual(Market.compare(rows,['AAA','BBB'],20),[
    {date:'2026-01-02',values:[100,100],mean:100},
    {date:'2026-01-06',values:[200,50],mean:125}
  ]);
  assert.deepEqual(Market.compare(rows,['AAA','CCC'],20),[]);
});
test('rejects invalid calendar day, missing values, duplicate identity and markup', () => {
  for (const line of ['2026-02-30,AAA,10,3','2026-01-02,AAA,10,','2026-01-02,<B>,10,3','2026-01-02,AAA,10,3\n2026-01-02,AAA,11,3']) {
    assert.throws(() => Market.parse(head + line));
  }
});
