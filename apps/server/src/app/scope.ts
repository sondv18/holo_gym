// SPDX-License-Identifier: GPL-3.0-or-later
// Phạm vi dữ liệu theo chi nhánh (BR-34) và HLV chỉ thấy lịch của mình (BR-33).
import { roleCan } from '@gym/shared';
import type { Actor } from '../core/context.ts';
import { forbidden } from '../core/errors.ts';

/** Chi nhánh bị giới hạn của tài khoản; null = mọi chi nhánh. */
export const branchOf = (actor: Actor): string | null => actor.branchId;

export function assertBranch(actor: Actor, branchId: string | null | undefined): void {
  if (actor.branchId && branchId && branchId !== actor.branchId) throw forbidden('Dữ liệu thuộc chi nhánh khác');
}

/** HLV (không có quyền xem lịch mọi người) chỉ thấy buổi mình dạy: trả staffId để lọc, null = không lọc. */
export function trainerFilter(actor: Actor): string | null {
  if (roleCan(actor.role, 'schedule.view_all')) return null;
  if (!actor.staffId) throw forbidden('Tài khoản chưa gắn với huấn luyện viên nào');
  return actor.staffId;
}

/** HLV chỉ điểm danh / xác nhận buổi của mình (BR-33). */
export function assertOwnSession(actor: Actor, staffId: string | null): void {
  if (actor.role !== 'trainer') return;
  if (!actor.staffId || actor.staffId !== staffId) throw forbidden('Huấn luyện viên chỉ xác nhận buổi mình dạy');
}
