// SPDX-License-Identifier: GPL-3.0-or-later
// Định dạng tiền / số: không bao giờ hiện "-0" hay "-0 ₫".
import { describe, expect, it } from 'vitest';
import { fmtNum, fmtVnd } from './format.ts';

const plain = (s: string) => s.replace(/\s/g, ' ');

describe('fmtVnd / fmtNum', () => {
  it('-0 và số âm làm tròn về 0 hiện là 0, không có dấu âm', () => {
    for (const v of [-0, 0, -0.4, 0.4, 0 * -1]) {
      expect(plain(fmtVnd(v))).toBe('0 ₫');
      expect(fmtVnd(v)).not.toMatch(/^-/);
    }
    expect(fmtNum(-0)).toBe('0');
    expect(fmtNum(-0.0001)).toBe('0');
  });
  it('số âm thật vẫn giữ dấu âm', () => {
    expect(plain(fmtVnd(-70000))).toBe('-70.000 ₫');
    expect(fmtNum(-3)).toBe('-3');
    expect(plain(fmtVnd(1234567))).toBe('1.234.567 ₫');
  });
});
