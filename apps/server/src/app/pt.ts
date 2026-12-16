// SPDX-License-Identifier: GPL-3.0-or-later
// Buổi tập 1-1 với PT (docs/02-dac-ta.md mục 7: BR-21..23): hẹn lịch chống trùng, xác nhận buổi đã tập, trừ buổi, chốt tiền PT.
import type { z } from 'zod';
import { hmToMin, type PtCancelInput, type PtConfirmInput, type PtInput, type PtSessionDto } from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';
import { getPolicy } from './policy.ts';
import { assertBranch, assertOwnSession, trainerFilter } from './scope.ts';
import { assertNoConflict } from './slots.ts';
import { blockReason, loadMs, ptScheduledOf, usedOf } from './memberships.ts';

const PT_SQL = `SELECT p.*, e.code AS ms_code, m.name AS member_name, m.code AS member_code, t.name AS trainer_name, r.name AS room_name
  FROM pt_sessions p JOIN memberships e ON e.id = p.membership_id JOIN members m ON m.id = p.member_id JOIN staff t ON t.id = p.trainer_id LEFT JOIN rooms r ON r.id = p.room_id`;

const ptDto = (r: Row): PtSessionDto => ({
  id: r.id,
  membershipId: r.membership_id,
  membershipCode: r.ms_code,
  memberId: r.member_id,
  memberName: r.member_name,
  memberCode: r.member_code,
  trainerId: r.trainer_id,
  trainerName: r.trainer_name,
  branchId: r.branch_id,
  roomId: r.room_id ?? null,
  roomName: r.room_name ?? null,
  day: r.day,
  startMin: r.start_min,
  endMin: r.end_min,
  status: r.status,
  ptPay: r.pt_pay,
  counted: !!r.counted,
  note: r.note,
  cancelReason: r.cancel_reason ?? null,
});
const getPt = (ctx: AppContext, id: string) => ptDto(ctx.db.get<Row>(`${PT_SQL} WHERE p.id = ?`, id)!);
export const ptOf = (ctx: AppContext, memberId: string): PtSessionDto[] => ctx.db.all<Row>(`${PT_SQL} WHERE p.member_id = ? ORDER BY p.day DESC, p.start_min DESC LIMIT 300`, memberId).map(ptDto);

export function listPt(ctx: AppContext, actor: Actor, q: { from: string; to: string; trainerId?: string; includeCancelled?: boolean }): PtSessionDto[] {
  requirePerm(actor, 'schedule.view');
  const tr = trainerFilter(actor) ?? q.trainerId ?? null;
  return ctx.db
    .all<Row>(
      `${PT_SQL} WHERE p.day >= ? AND p.day <= ? AND (? IS NULL OR p.branch_id = ?) AND (? IS NULL OR p.trainer_id = ?) AND (? = 1 OR p.status <> 'cancelled')
       ORDER BY p.day, p.start_min LIMIT 3000`,
      q.from,
      q.to,
      actor.branchId,
      actor.branchId,
      tr,
      tr,
      q.includeCancelled ? 1 : 0,
    )
    .map(ptDto);
}

/** BR-21: hẹn buổi PT: gói PT dùng được vào ngày đó, còn buổi (đã dùng + đã hẹn < tổng), không trùng HLV / phòng / hội viên. */
export function schedulePt(ctx: AppContext, actor: Actor, i: z.infer<typeof PtInput>): PtSessionDto {
  requirePerm(actor, 'pt.manage');
  const dup = ctx.db.get<Row>('SELECT id FROM pt_sessions WHERE client_key = ?', i.clientKey);
  if (dup) return getPt(ctx, dup.id);
  let id = '';
  ctx.db.tx(() => {
    const m = loadMs(ctx, actor, i.membershipId);
    if (m.kind !== 'pt') throw badRequest('Chỉ hẹn PT với gói PT');
    if (i.day < shopDay(ctx)) throw badRequest('Không hẹn lùi ngày');
    const member = ctx.db.get<Row>('SELECT branch_id FROM members WHERE id = ?', m.member_id)!;
    const room = i.roomId ? ctx.db.get<Row>('SELECT * FROM rooms WHERE id = ?', i.roomId) : null;
    if (i.roomId && !room) throw notFound('Phòng');
    const branch =
      (room?.branch_id as string) ?? m.branch_id ?? actor.branchId ?? member.branch_id ?? (ctx.db.get<Row>('SELECT id FROM branches ORDER BY created_at LIMIT 1')!.id as string);
    assertBranch(actor, branch);
    const why = blockReason(ctx, m, i.day, branch, { allowUsedUp: true });
    if (why) throw conflict('NO_VALID_PLAN', why);
    if (usedOf(ctx, m.id) + ptScheduledOf(ctx, m.id) >= m.visits_total) throw conflict('NO_SESSIONS_LEFT', 'Gói PT đã hết buổi (tính cả các buổi đã hẹn)');
    const trainerId = i.trainerId ?? m.trainer_id;
    if (!trainerId) throw badRequest('Chọn huấn luyện viên');
    if (!ctx.db.get('SELECT 1 FROM staff WHERE id = ? AND is_trainer = 1 AND active = 1', trainerId)) throw notFound('Huấn luyện viên');
    const slot = { day: i.day, startMin: hmToMin(i.start), endMin: hmToMin(i.start) + i.minutes, roomId: i.roomId, staffId: trainerId, memberId: m.member_id };
    if (slot.endMin > 24 * 60) throw badRequest('Giờ kết thúc vượt quá nửa đêm');
    assertNoConflict(ctx, slot);
    id = uuidv7();
    const now = ctx.now();
    ctx.db.run(
      `INSERT INTO pt_sessions(id, membership_id, member_id, trainer_id, branch_id, room_id, day, start_min, end_min, status, note, client_key, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,'scheduled',?,?,?,?,?)`,
      id,
      m.id,
      m.member_id,
      trainerId,
      branch,
      i.roomId,
      i.day,
      slot.startMin,
      slot.endMin,
      i.note,
      i.clientKey,
      actor.userId,
      now,
      now,
    );
    ctx.audit(actor, 'pt.schedule', 'pt_session', id, { ...i, trainerId });
  });
  ctx.notify('schedule', 'members');
  return getPt(ctx, id);
}

function loadPt(ctx: AppContext, actor: Actor, id: string): Row {
  const p = ctx.db.get<Row>('SELECT * FROM pt_sessions WHERE id = ?', id);
  if (!p) throw notFound('Buổi PT');
  assertBranch(actor, p.branch_id);
  return p;
}

/** BR-22: xác nhận buổi PT: đã tập → trừ buổi, chốt tiền PT theo đơn giá HLV; vắng không báo → trừ buổi theo chính sách, không tính tiền PT. */
export function confirmPt(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PtConfirmInput>): PtSessionDto {
  requirePerm(actor, 'pt.confirm');
  ctx.db.tx(() => {
    const p = loadPt(ctx, actor, id);
    assertOwnSession(actor, p.trainer_id);
    if (p.status !== 'scheduled') throw conflict('PT_CLOSED', 'Buổi đã xác nhận hoặc đã hủy');
    if (p.day > shopDay(ctx)) throw conflict('SESSION_FUTURE', 'Chưa đến ngày tập');
    assertOpen(ctx, p.day);
    const done = i.status === 'done';
    const counted = done || getPolicy(ctx).ptNoShowCounts ? 1 : 0;
    const pay = done ? ((ctx.db.get<Row>('SELECT pt_rate FROM staff WHERE id = ?', p.trainer_id)!.pt_rate as number) ?? 0) : 0;
    const now = ctx.now();
    ctx.db.run(
      'UPDATE pt_sessions SET status=?, counted=?, pt_pay=?, note=CASE WHEN ? <> \'\' THEN ? ELSE note END, confirmed_by=?, confirmed_at=?, updated_at=? WHERE id=?',
      i.status,
      counted,
      pay,
      i.note,
      i.note,
      actor.userId,
      now,
      now,
      id,
    );
    ctx.audit(actor, 'pt.confirm', 'pt_session', id, { status: i.status, counted, pay });
  });
  ctx.notify('schedule', 'members', 'payroll');
  return getPt(ctx, id);
}

/** BR-23: hủy buổi PT đã hẹn: lý do, không trừ buổi. HLV không tự hủy lịch. */
export function cancelPt(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PtCancelInput>): PtSessionDto {
  requirePerm(actor, 'pt.manage');
  ctx.db.tx(() => {
    const p = loadPt(ctx, actor, id);
    if (p.status !== 'scheduled') throw conflict('PT_CLOSED', 'Buổi đã xác nhận hoặc đã hủy');
    if (actor.role === 'trainer') throw forbidden();
    const now = ctx.now();
    ctx.db.run("UPDATE pt_sessions SET status='cancelled', cancel_reason=?, cancelled_by=?, cancelled_at=?, updated_at=? WHERE id=?", i.reason, actor.userId, now, now, id);
    ctx.audit(actor, 'pt.cancel', 'pt_session', id, { reason: i.reason });
  });
  ctx.notify('schedule', 'members');
  return getPt(ctx, id);
}
