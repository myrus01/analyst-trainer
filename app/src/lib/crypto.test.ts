import { describe, expect, it } from 'vitest';
import { sealText, sha256Hex, unsealText } from './crypto';

describe('crypto', () => {
  it('sha256 совпадает с известным значением', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('запечатывание обратимо и зависит от соли', async () => {
    const sql = "SELECT city, SUM(qty * price) -- выручка\nFROM orders WHERE status = 'paid'";
    const sealed = await sealText(sql, 'sql:A01');
    expect(sealed).not.toContain('SELECT');
    expect(await unsealText(sealed, 'sql:A01')).toBe(sql);
    expect(await unsealText(sealed, 'sql:A02')).not.toBe(sql);
  });
});
