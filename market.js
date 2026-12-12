(function (root) {
  'use strict';
  function parse(text) {
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    if (lines.shift()?.trim().toLowerCase() !== 'date,symbol,close,volume') {
      throw new Error('表头须为 date,symbol,close,volume');
    }
    const seen = new Set();
    const rows = lines.map((line, i) => {
      const [date, symbol, price, size, extra] = line.split(',').map(x => x.trim());
      const day = new Date(date + 'T00:00:00Z');
      const close = Number(price), volume = Number(size);
      if (extra !== undefined || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date ||
          !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol) || !/^\d+(\.\d+)?$/.test(price) ||
          !Number.isFinite(close) || close <= 0 || !/^\d+$/.test(size) ||
          !Number.isSafeInteger(volume)) throw new Error('第 ' + (i + 2) + ' 行无效');
      const key = date + '/' + symbol;
      if (seen.has(key)) throw new Error('交易日和标的重复：' + key);
      seen.add(key);
      return {date, symbol, close, volume};
    });
    if (!rows.length) throw new Error('文件没有行情行');
    return rows.sort((a,b) => a.date.localeCompare(b.date));
  }
  function compare(rows, symbols, limit) {
    if (!symbols.length) return [];
    const days = new Map();
    for (const r of rows) {
      if (!days.has(r.date)) days.set(r.date, new Map());
      days.get(r.date).set(r.symbol, r.close);
    }
    const dates = [...days.keys()].sort().filter(date => symbols.every(s => days.get(date).has(s))).slice(-limit);
    if (dates.length < 2) return [];
    return dates.map(date => {
      const values = symbols.map(s => 100 * (days.get(date).get(s) / days.get(dates[0]).get(s)));
      if (!values.every(Number.isFinite)) throw new Error('指数超出可表示范围');
      const mean = values.reduce((a,b) => a + b / values.length, 0);
      return {date, values, mean};
    });
  }
  // Synthetic observations only. DEMOB deliberately skips the second day.
  const exampleCsv = `date,symbol,close,volume
2026-01-05,DEMOA,100,820
2026-01-05,DEMOB,100,530
2026-01-06,DEMOA,101,920
2026-01-07,DEMOA,103,1080
2026-01-07,DEMOB,99,640
2026-01-08,DEMOA,102,970
2026-01-08,DEMOB,98,590
2026-01-09,DEMOA,101,860
2026-01-09,DEMOB,100,716
2026-01-12,DEMOA,104,1084
2026-01-12,DEMOB,99,883
2026-01-13,DEMOA,106,950
2026-01-13,DEMOB,97,773
2026-01-14,DEMOA,104,930
2026-01-14,DEMOB,96,801
2026-01-15,DEMOA,105,1190
2026-01-15,DEMOB,97,720
2026-01-16,DEMOA,104,1110
2026-01-16,DEMOB,99,950
2026-01-20,DEMOA,107,1170
2026-01-20,DEMOB,96,811
2026-01-21,DEMOA,109,1400
2026-01-21,DEMOB,94,760
2026-01-22,DEMOA,110,1120
2026-01-22,DEMOB,92,840
2026-01-23,DEMOA,105,970
2026-01-23,DEMOB,95,590`;
  const api = {parse, compare, exampleCsv};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Market = api;
})(globalThis);
