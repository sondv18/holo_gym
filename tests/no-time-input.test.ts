// SPDX-License-Identifier: GPL-3.0-or-later
// Ô giờ dùng TimeInput (24h, components/ui.tsx), không dùng <input type="time">: trình duyệt tiếng Việt hiện "09:00 SA".
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const web = path.resolve(import.meta.dirname, '../apps/web/src');
const walk = (d: string): string[] =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.tsx') ? [path.join(d, e.name)] : []));

it('không còn type="time" trong giao diện', () => {
  const bad = walk(web).filter((f) => /type="time"/.test(fs.readFileSync(f, 'utf8')));
  expect(bad.map((f) => path.relative(web, f))).toEqual([]);
});
