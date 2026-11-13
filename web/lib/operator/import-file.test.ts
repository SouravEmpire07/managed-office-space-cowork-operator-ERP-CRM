import { describe, expect, test } from 'vitest';
import * as XLSX from 'xlsx';
import { parseDate, parseNum } from './domain/import';
import { readSheet, sha256Hex } from './import-file';

const book = (build: (ws: XLSX.WorkSheet) => void, aoa: unknown[][]): ArrayBuffer => {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  build(ws);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'S');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
};

describe('readSheet (real SheetJS round trip)', () => {
  const rows = [
    ['Client sheet'],
    [],
    ['Centre Code', 'Client ID', 'Notes', 'WS Count', 'Price/WS', 'Start Date'],
    ['BLR01', 'NWA', 'x', 10, '₹1,23,000', 46000],
    [null, null, null, null, null, null],
    ['BLR02', 'KFT', '', 5, 9000, '01-12-2026'],
  ];

  test('header below a title row: blanks skipped, real Excel row numbers, serials kept as numbers', async () => {
    const out = await readSheet(book(() => {}, rows));
    expect(out.map((r) => r.excel)).toEqual([4, 6]);
    expect(out[0]).toMatchObject({ code: 'BLR01', alias: 'NWA', ws: 10, price: '₹1,23,000', start: 46000 });
    expect(out[1]).toMatchObject({ code: 'BLR02', start: '01-12-2026' });
  });

  test('a used range that starts below row 1 still reports real rows', async () => {
    const out = await readSheet(book((ws) => { ws['!ref'] = 'A3:F6'; }, rows));
    expect(out.map((r) => r.excel)).toEqual([4, 6]);
  });

  test('a date cell is not turned into a JS Date (no IST day shift)', async () => {
    const buf = book((ws) => { ws.F4 = { t: 'n', v: 46000, z: 'dd-mm-yyyy' }; }, rows);
    const out = await readSheet(buf);
    expect(typeof out[0].start).toBe('number');
  });
});

describe('readSheet with CSV', () => {
  const csv = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer; // BOM-less UTF-8
  const head = 'Centre Code,Client ID,WS Count,Price/WS,Start Date,End Date\n';

  test('day-first dates are kept as text, never swapped to month-first', async () => {
    const out = await readSheet(csv(`${head}BLR01,NWA,10,9000,01-12-2026,13-11-2027\n`));
    expect(parseDate(out[0].start)).toBe('2026-12-01');
    expect(parseDate(out[0].end)).toBe('2027-11-13');
  });

  test('a rupee amount in a BOM-less UTF-8 CSV still parses', async () => {
    const out = await readSheet(csv(`${head}BLR01,NWA,10,"₹1,23,000",01-12-2026,\n`));
    expect(parseNum(out[0].price)).toBe(123000);
  });

  test('non-ASCII text in a BOM-less UTF-8 CSV arrives exactly as typed (not mojibake)', async () => {
    const out = await readSheet(csv('Centre Code,Client ID,Client Name,Price/WS\nBLR01,ZOE,Zoë Café Pvt — ₹ Ltd,"₹9,000"\n'));
    expect(out[0].name).toBe('Zoë Café Pvt — ₹ Ltd');
    expect(out[0].price).toBe('₹9,000');
  });

  test('a UTF-8 CSV with a BOM reads the same, without the BOM leaking into the first header', async () => {
    const out = await readSheet(csv('﻿Centre Code,Client ID,Client Name\nBLR01,ZOE,Zoë\n'));
    expect(out[0]).toMatchObject({ code: 'BLR01', alias: 'ZOE', name: 'Zoë' });
  });
});

test('sha256Hex matches the known digest of "abc"', async () => {
  const bytes = new TextEncoder().encode('abc');
  expect(await sha256Hex(bytes.buffer as ArrayBuffer)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
