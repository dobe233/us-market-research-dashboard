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
  if (typeof module !== 'undefined') module.exports = {parse, compare};
  else root.Market = {parse, compare};
})(globalThis);
