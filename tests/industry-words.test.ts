// SPDX-License-Identifier: GPL-3.0-or-later
// Mã nguồn, bản dịch và tài liệu người dùng không sót chữ của ngành khác từ các khuôn dựng
// (HOLO Center: học viên, học phí, giáo viên...; HOLO Salon: thợ, xoay tua, cắt tóc).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const OTHER = /học viên|học phí|giáo viên|giáo vụ|khóa học|ghi danh|phụ huynh|xoay tua|cắt tóc|\bthợ\b|student|tuition|teacher|stylist|enrol/i;

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!['node_modules', 'dist', 'marketing'].includes(e.name)) walk(p, out);
    } else if (/\.(ts|tsx|md|txt|nsi|cs|sh|yml|example)$/.test(e.name) && !e.name.endsWith('.test.ts')) out.push(p);
  }
  return out;
}

// docs/01, docs/03 kể lại app dựng từ khuôn nào nên được nhắc tên ngành của khuôn.
const SKIP = new Set(['docs/01-mo-ta-san-pham.md', 'docs/03-ke-hoach.md']);
const files = ['apps/server/src', 'apps/web/src', 'packages/shared/src', 'docs', 'deploy', 'installer', 'launcher']
  .flatMap((d) => (fs.existsSync(path.join(root, d)) ? walk(path.join(root, d)) : []))
  .map((f) => path.relative(root, f).replaceAll('\\', '/'))
  .filter((f) => !SKIP.has(f));

describe('không sót chữ của ngành khác', () => {
  it('có quét tệp', () => expect(files.length).toBeGreaterThan(50));
  it.each(files)('%s', (f) => {
    const bad = fs
      .readFileSync(path.join(root, f), 'utf8')
      .split('\n')
      .map((l, i) => [i + 1, l] as const)
      .filter(([, l]) => OTHER.test(l))
      .map(([n, l]) => `${n}: ${l.trim().slice(0, 120)}`);
    expect(bad).toEqual([]);
  });
});
