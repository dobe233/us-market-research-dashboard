import assert from 'node:assert/strict';
import test from 'node:test';
import Market from './market.js';
const head = 'date,symbol,close,volume\n';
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
