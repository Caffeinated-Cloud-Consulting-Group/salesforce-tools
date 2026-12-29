import { describe, expect, it } from 'vitest';
import {
  convertBulk,
  convertId,
  formatBulkCsv,
  mountIdTool,
} from '../../src/tools/id/index';

describe('id/convert — spec §4.4 vectors', () => {
  const valid15To18: Array<[string, string]> = [
    ['001000000000000', '001000000000000AAA'],
    ['ABCDE00000ABCDE', 'ABCDE00000ABCDE5A5'],
    ['abcde00000abcde', 'abcde00000abcdeAAA'],
    ['001Ab00000XyZ12', '001Ab00000XyZ12IAF'],
    ['A0000BC000DEF00', 'A0000BC000DEF00BDH'],
    ['ZZZZZZZZZZZZZZZ', 'ZZZZZZZZZZZZZZZ555'],
    ['00300000003T2PG', '00300000003T2PGAA0'],
    ['001xa000003DIlo', '001xa000003DIloAAG'],
  ];

  it.each(valid15To18)('converts 15-char %s to %s', (id15, expected18) => {
    const res = convertId(id15);
    expect(res.ok).toBe(true);
    expect(res.id15).toBe(id15);
    expect(res.id18).toBe(expected18);
    expect(res.caseRestored).toBe(false);
  });

  it('converts canonical 18-char to 15-char without warning', () => {
    const res = convertId('001Ab00000XyZ12IAF');
    expect(res.ok).toBe(true);
    expect(res.id15).toBe('001Ab00000XyZ12');
    expect(res.id18).toBe('001Ab00000XyZ12IAF');
    expect(res.caseRestored).toBe(false);
    expect(res.warning).toBeUndefined();
  });

  it('restores casing from suffix when 18-char input differs in case (Apex Id.valueOf(str, true))', () => {
    for (const raw of ['0D5B000001DVM9tkAh', '001ab00000xyz12iaf', '001AB00000XYZ12IAF']) {
      const res = convertId(raw);
      expect(res.ok).toBe(true);
      expect(res.caseRestored).toBe(true);
      expect(res.warning).toContain('Case restored');
    }
    const apexVec = convertId('0D5B000001DVM9tkAh');
    expect(apexVec.id15).toBe('0D5B000001DVM9t');
    expect(apexVec.id18).toBe('0D5B000001DVM9tKAH');

    const alteredSuffix = convertId('001Ab00000XyZ12AAA');
    expect(alteredSuffix.ok).toBe(true);
    expect(alteredSuffix.id15).toBe('001ab00000xyz12');
    expect(alteredSuffix.id18).toBe('001ab00000xyz12AAA');
    expect(alteredSuffix.caseRestored).toBe(true);
  });

  it('rejects invalid suffix characters and impossible digit-uppercase bits', () => {
    const badSuffixChar = convertId('001Ab00000XyZ126AA');
    expect(badSuffixChar.ok).toBe(false);
    expect(badSuffixChar.error).toContain("'6'");

    const badDigitBit = convertId('001Ab00000XyZ12BAA');
    expect(badDigitBit.ok).toBe(false);
    expect(badDigitBit.error).toContain('digit');
  });

  it('cleans surrounding whitespace, NBSP, quotes, and trailing commas', () => {
    const inputs = [
      '  \u00A0001Ab00000XyZ12\u00A0  ',
      "'001Ab00000XyZ12'",
      '"001Ab00000XyZ12"',
      "'001Ab00000XyZ12',",
      '\u201C001Ab00000XyZ12\u201D,',
      '`001Ab00000XyZ12`,',
    ];
    for (const raw of inputs) {
      const res = convertId(raw);
      expect(res.ok).toBe(true);
      expect(res.id18).toBe('001Ab00000XyZ12IAF');
    }
  });

  it('extracts IDs safely from Lightning, Classic, Setup, and 15-char SObject URLs', () => {
    const urls = [
      'https://example.lightning.force.com/lightning/r/Account/001Ab00000XyZ12IAF/view',
      'https://example.lightning.force.com/lightning/r/ContentDocument/001Ab00000XyZ12IAF/related/AttachedContentDocuments/view',
      'https://example.my.salesforce.com/001Ab00000XyZ12',
      'https://example.my.salesforce.com/setup/page?id=001Ab00000XyZ12',
      'https://example.lightning.force.com/lightning/setup/ManageUsers/page?address=%2F001Ab00000XyZ12IAF%3Fnoredirect%3D1',
    ];
    for (const u of urls) {
      const res = convertId(u);
      expect(res.ok).toBe(true);
      expect(res.extractedFromUrl).toBe(true);
      expect(res.id15).toBe('001Ab00000XyZ12');
      expect(res.id18).toBe('001Ab00000XyZ12IAF');
    }

    const objHome = convertId('https://example.lightning.force.com/lightning/o/ServiceContract/list');
    expect(objHome.ok).toBe(false);

    const ambiguous = convertId(
      'https://example.my.salesforce.com/apex/Compare?left=001Ab00000XyZ12&right=00300000003T2PG'
    );
    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.error).toContain('Multiple candidate IDs');
  });

  it('reports exact character position and wrong length errors', () => {
    const badChar = convertId('001Ab00000XyZ1_');
    expect(badChar.ok).toBe(false);
    expect(badChar.error).toContain("'_'" );
    expect(badChar.error).toContain('position 15');

    const badSpace = convertId('001Ab00000 XyZ1');
    expect(badSpace.ok).toBe(false);
    expect(badSpace.error).toContain('whitespace');
    expect(badSpace.error).toContain('position 11');

    expect(convertId('001Ab00000XyZ1').error).toContain('found 14');
    expect(convertId('001Ab00000XyZ12I').error).toContain('found 16');
    expect(convertId('001Ab00000XyZ12IAFX').error).toContain('found 19');
  });

  it('satisfies round-trip property test across 500 random 15-character IDs', () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let seed = 421337;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let t = 0; t < 500; t++) {
      let id15 = '';
      for (let i = 0; i < 15; i++) {
        id15 += chars[Math.floor(nextRand() * chars.length)];
      }
      const fwd = convertId(id15);
      expect(fwd.ok).toBe(true);
      const id18 = fwd.id18!;
      expect(convertId(id18).id15).toBe(id15);
      expect(convertId(id18.toLowerCase()).id15).toBe(id15);
      expect(convertId(id18.toUpperCase()).id15).toBe(id15);
    }
  });

  it('handles bulk conversion preserving line numbers, duplicates, CSV export, and 1,000-line cap', () => {
    const input = [
      '001Ab00000XyZ12',
      '',
      'bad_id',
      '001Ab00000XyZ12',
      '001ab00000xyz12iaf',
    ].join('\n');

    const bulk = convertBulk(input);
    expect(bulk.overLimit).toBe(false);
    expect(bulk.totalNonBlank).toBe(4);
    expect(bulk.validCount).toBe(3);
    expect(bulk.invalidCount).toBe(1);
    expect(bulk.rows.map((r) => r.line)).toEqual([1, 3, 4, 5]);

    const csv = formatBulkCsv(bulk);
    expect(csv.trim().split('\n')).toEqual([
      'line,id15,id18,status',
      '1,001Ab00000XyZ12,001Ab00000XyZ12IAF,ok',
      '4,001Ab00000XyZ12,001Ab00000XyZ12IAF,ok',
      '5,001Ab00000XyZ12,001Ab00000XyZ12IAF,case_restored',
    ]);

    const tooMany = Array.from({ length: 1001 }, () => '001000000000000').join('\n');
    const over = convertBulk(tooMany);
    expect(over.ok).toBe(false);
    expect(over.overLimit).toBe(true);
  });

  it('mounts in DOM, converts values, and never leaks record IDs into the URL', () => {
    history.replaceState(null, '', '/');
    const host = document.createElement('div');
    document.body.appendChild(host);

    const inst = mountIdTool(host);
    inst.setValue('001Ab00000XyZ12');
    expect(inst.getValue()).toBe('001Ab00000XyZ12');
    expect(host.textContent).toContain('001Ab00000XyZ12IAF');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');

    inst.destroy();
    document.body.removeChild(host);
  });
});
