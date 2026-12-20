// SPDX-License-Identifier: GPL-3.0-or-later
// Màn Nhân sự mở cho catalog.manage (quản lý), nhưng GET /users chỉ cho users.manage (chủ phòng tập).
// Trước đây màn gọi /users với mọi người => quản lý bị 403 và màn treo "đang tải". Màn phải chỉ gọi khi có quyền.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { permissionsOf } from '@gym/shared';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '../apps/web/src/pages/Staff.tsx'), 'utf8');

describe('Nhân sự với vai trò quản lý', () => {
  it('quản lý vào được màn Nhân sự nhưng không có quyền tài khoản', () => {
    expect(permissionsOf('manager')).toContain('catalog.manage');
    expect(permissionsOf('manager')).not.toContain('users.manage');
  });
  it('truy vấn /users chỉ chạy khi có users.manage, màn không chờ dữ liệu đó', () => {
    expect(src).toMatch(/api\.get<UserDto\[\]>\('\/users'\), enabled: canUsers/);
    expect(src).toMatch(/canUsers && !users\.data/);
    expect(src).not.toMatch(/!staff\.data \|\| !users\.data/);
  });
});
