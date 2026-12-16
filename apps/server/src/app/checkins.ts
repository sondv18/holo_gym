// SPDX-License-Identifier: GPL-3.0-or-later
// Check-in tại quầy (docs/02-dac-ta.md mục 5): tìm theo tên / SĐT / mã thẻ QR, kiểm hiệu lực gói, trừ lượt, chống trừ trùng.
import type { z } from 'zod';
import { roleCan, type CheckinDto, type CheckinInput, type EntryCheckDto, type MemberDto, type VoidInput } from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { getPolicy } from './policy.ts';
import { assertBranch } from './scope.ts';
import { totalsOf } from './fees.ts';
import { blockReason, usedOf } from './memberships.ts';
import { loadMemberRow, memberDto, searchMembers } from './members.ts';

const CK_SQL = `SELECT c.*, s.name AS member_name, s.code AS member_code, e.code AS ms_code, e.plan_name, e.kind, e.visits_total, e.end_day,
  b.name AS branch_name, u.full_name AS user_name FROM checkins c JOIN members s ON s.id = c.member_id JOIN memberships e ON e.id = c.membership_id
  JOIN branches b ON b.id = c.branch_id LEFT JOIN users u ON u.id = c.created_by`;

function ckDto(ctx: AppContext, r: Row, extra: { repeat?: boolean; balance?: number } = {}): CheckinDto {
  return {
    id: r.id,
    memberId: r.member_id,
    memberName: r.member_name,
    memberCode: r.member_code,
    membershipId: r.membership_id,
    membershipCode: r.ms_code,
    planName: r.plan_name,
    planKind: r.kind,
    branchName: r.branch_name,
    day: r.day,
    at: r.at,
    method: r.method,
    counted: !!r.counted,
    status: r.status,
    voidReason: r.void_reason ?? null,
    createdBy: r.user_name ?? null,
    visitsLeft: r.kind === 'time' ? null : Math.max(0, r.visits_total - usedOf(ctx, r.membership_id)),
    endDay: r.end_day,
    repeat: extra.repeat ?? false,
    balance: extra.balance ?? 0,
  };
}

export const checkinsOf = (ctx: AppContext, memberId: string): CheckinDto[] =>
  ctx.db.all<Row>(`${CK_SQL} WHERE c.member_id = ? ORDER BY c.at DESC LIMIT 200`, memberId).map((r) => ckDto(ctx, r));

export function listCheckins(ctx: AppContext, actor: Actor, day: string): CheckinDto[] {
  requirePerm(actor, 'checkin');
  return ctx.db.all<Row>(`${CK_SQL} WHERE c.day = ? AND (? IS NULL OR c.branch_id = ?) ORDER BY c.at DESC LIMIT 2000`, day, actor.branchId, actor.branchId).map((r) => ckDto(ctx, r));
}

/** Tìm hội viên ở quầy: mã thẻ / mã hội viên khớp đúng thì trả đúng một người (quét QR). */
export function findForCheckin(ctx: AppContext, actor: Actor, q: string): MemberDto[] {
  requirePerm(actor, 'checkin');
  const exact = ctx.db.get<Row>('SELECT * FROM members WHERE card_code = ? OR code = ?', q.trim(), q.trim().toUpperCase());
  if (exact && (!actor.branchId || !exact.branch_id || exact.branch_id === actor.branchId)) return [memberDto(ctx, exact)];
  return searchMembers(ctx, actor, { q, limit: 20 }).map((r) => memberDto(ctx, r));
}

function branchFor(ctx: AppContext, actor: Actor, member: Row, branchId: string | null): string {
  const b = actor.branchId ?? branchId ?? member.branch_id ?? (ctx.db.get<Row>('SELECT id FROM branches WHERE active = 1 ORDER BY created_at LIMIT 1')?.id as string);
  if (!b || !ctx.db.get('SELECT 1 FROM branches WHERE id = ?', b)) throw notFound('Chi nhánh');
  assertBranch(actor, b);
  return b;
}

/** BR-07: gói nào dùng được hôm nay ở chi nhánh này, gói nào không và vì sao. */
export function entryCheck(ctx: AppContext, actor: Actor, memberId: string, branchId: string | null): EntryCheckDto {
  requirePerm(actor, 'checkin');
  const m = loadMemberRow(ctx, actor, memberId);
  const today = shopDay(ctx);
  const branch = branchFor(ctx, actor, m, branchId);
  const usable: EntryCheckDto['usable'] = [];
  const blocked: EntryCheckDto['blocked'] = [];
  for (const e of ctx.db.all<Row>("SELECT * FROM memberships WHERE member_id = ? AND status = 'active' AND end_day >= ? ORDER BY end_day", memberId, addDaysBack(today))) {
    const inToday = !!ctx.db.get("SELECT 1 FROM checkins WHERE membership_id = ? AND day = ? AND status = 'ok'", e.id, today);
    const why = blockReason(ctx, e, today, branch, { allowUsedUp: inToday });
    const left = e.kind === 'time' ? null : Math.max(0, e.visits_total - usedOf(ctx, e.id));
    if (why) blocked.push({ membershipId: e.id, code: e.code, planName: e.plan_name, reason: why });
    else usable.push({ membershipId: e.id, code: e.code, planName: e.plan_name, kind: e.kind, endDay: e.end_day, visitsLeft: left, checkedInToday: inToday });
  }
  const todayCheckins = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM checkins WHERE member_id = ? AND day = ? AND status = 'ok'", memberId, today)!.n as number;
  return { member: memberDto(ctx, m, today), usable, blocked, todayCheckins };
}
/** Gói hết hạn trong 30 ngày qua vẫn hiện trong danh sách bị chặn để lễ tân biết lý do. */
function addDaysBack(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 30);
  return d.toISOString().slice(0, 10);
}

/**
 * BR-07/08/10: check-in. Chọn gói theo thứ tự: gói đã vào hôm nay (không trừ thêm) → gói thời hạn → gói PT → gói lượt sắp hết hạn nhất.
 * Gói lượt trừ một lượt cho lần vào đầu tiên trong ngày. Không có gói hợp lệ → chặn, ghi nhật ký lý do.
 */
export function checkin(ctx: AppContext, actor: Actor, i: z.infer<typeof CheckinInput>): CheckinDto {
  requirePerm(actor, 'checkin');
  const dup = ctx.db.get<Row>('SELECT id FROM checkins WHERE client_key = ?', i.clientKey);
  if (dup) return ckDto(ctx, ctx.db.get<Row>(`${CK_SQL} WHERE c.id = ?`, dup.id)!, { repeat: true });
  let id = '';
  let repeat = false;
  let balance = 0;
  let denied: { reason: string; memberId: string } | null = null;
  ctx.db.tx(() => {
    const check = entryCheck(ctx, actor, i.memberId, i.branchId);
    const member = loadMemberRow(ctx, actor, i.memberId);
    const branch = branchFor(ctx, actor, member, i.branchId);
    balance = totalsOf(ctx, i.memberId).balance;
    let pick = i.membershipId ? check.usable.find((u) => u.membershipId === i.membershipId) : undefined;
    if (i.membershipId && !pick) {
      const b = check.blocked.find((x) => x.membershipId === i.membershipId);
      denied = { reason: b?.reason ?? 'Gói không dùng được', memberId: i.memberId };
      return;
    }
    if (!pick) {
      const rank = (u: EntryCheckDto['usable'][number]) => (u.checkedInToday ? 0 : u.kind === 'time' ? 1 : u.kind === 'pt' ? 2 : 3);
      pick = [...check.usable].sort((a, b) => rank(a) - rank(b) || a.endDay.localeCompare(b.endDay))[0];
    }
    if (!pick) {
      denied = { reason: check.blocked.length ? check.blocked.map((b) => `${b.planName}: ${b.reason}`).join('; ') : 'Hội viên chưa có gói tập', memberId: i.memberId };
      return;
    }
    if (balance > 0 && getPolicy(ctx).blockDebtCheckin && !roleCan(actor.role, 'fee.discount_any')) {
      denied = { reason: `Hội viên còn nợ ${balance.toLocaleString('vi-VN')} đ`, memberId: i.memberId };
      return;
    }
    const today = shopDay(ctx);
    repeat = pick.checkedInToday;
    const counted = pick.kind === 'visits' && !ctx.db.get("SELECT 1 FROM checkins WHERE membership_id = ? AND day = ? AND status = 'ok' AND counted = 1", pick.membershipId, today);
    id = uuidv7();
    ctx.db.run(
      'INSERT INTO checkins(id, member_id, membership_id, branch_id, day, at, method, counted, status, client_key, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id,
      i.memberId,
      pick.membershipId,
      branch,
      today,
      ctx.now(),
      i.method,
      counted ? 1 : 0,
      'ok',
      i.clientKey,
      actor.userId,
    );
    ctx.audit(actor, 'checkin', 'checkin', id, { memberId: i.memberId, membershipId: pick.membershipId, counted, repeat });
  });
  if (denied) {
    const d = denied as { reason: string; memberId: string };
    ctx.audit(actor, 'checkin.denied', 'member', d.memberId, { reason: d.reason });
    throw conflict('NO_VALID_PLAN', `Không cho vào: ${d.reason}`);
  }
  ctx.notify('checkins');
  return ckDto(ctx, ctx.db.get<Row>(`${CK_SQL} WHERE c.id = ?`, id)!, { repeat, balance });
}

/** BR-09: hủy lượt check-in nhầm (trả lại lượt đã trừ), cần quyền + lý do. */
export function voidCheckin(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VoidInput>): CheckinDto {
  requirePerm(actor, 'checkin.void');
  ctx.db.tx(() => {
    const c = ctx.db.get<Row>('SELECT * FROM checkins WHERE id = ?', id);
    if (!c) throw notFound('Lượt check-in');
    assertBranch(actor, c.branch_id);
    if (c.status !== 'ok') throw conflict('ALREADY_VOID', 'Lượt này đã hủy');
    ctx.db.run("UPDATE checkins SET status='void', voided_by=?, voided_at=?, void_reason=? WHERE id=?", actor.userId, ctx.now(), i.reason, id);
    // Lượt trừ chuyển sang lần vào khác cùng ngày của gói (nếu có)
    if (c.counted) {
      const other = ctx.db.get<Row>("SELECT id FROM checkins WHERE membership_id = ? AND day = ? AND status = 'ok' ORDER BY at LIMIT 1", c.membership_id, c.day);
      if (other) ctx.db.run('UPDATE checkins SET counted = 1 WHERE id = ?', other.id);
    }
    ctx.audit(actor, 'checkin.void', 'checkin', id, { before: c, reason: i.reason });
  });
  ctx.notify('checkins', 'members');
  return ckDto(ctx, ctx.db.get<Row>(`${CK_SQL} WHERE c.id = ?`, id)!);
}
