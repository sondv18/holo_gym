// SPDX-License-Identifier: GPL-3.0-or-later
// Gói tập của hội viên (docs/02-dac-ta.md mục 4): bán / gia hạn, bảo lưu, chuyển nhượng, nâng gói, hủy gói.
// Lượt đã dùng = lượt mang sang + check-in có trừ + vắng lớp có trừ + buổi PT có trừ (BR-08, BR-19, BR-22).
import type { z } from 'zod';
import {
  addDays,
  commissionOf,
  daysBetween,
  endDayOf,
  remainingValue,
  type FreezeInput,
  type MembershipDto,
  type MsCancelInput,
  type MsState,
  type SellInput,
  type TransferInput,
  type UnfreezeInput,
  type UpgradeInput,
} from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { compactDay, nextCode } from '../core/codes.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { getPolicy } from './policy.ts';
import { assertBranch } from './scope.ts';
import { addCharge, assertDiscountAllowed, loadMember } from './fees.ts';

// ---------- tính toán
export function usedOf(ctx: AppContext, msId: string): number {
  const r = ctx.db.get<Row>(
    `SELECT m.visits_carried
       + (SELECT COUNT(*) FROM checkins c WHERE c.membership_id = m.id AND c.status = 'ok' AND c.counted = 1)
       + (SELECT COUNT(*) FROM class_bookings b WHERE b.membership_id = m.id AND b.counted = 1)
       + (SELECT COUNT(*) FROM pt_sessions p WHERE p.membership_id = m.id AND p.counted = 1) AS n
     FROM memberships m WHERE m.id = ?`,
    msId,
  );
  return (r?.n as number) ?? 0;
}

export const ptScheduledOf = (ctx: AppContext, msId: string): number =>
  ctx.db.get<Row>("SELECT COUNT(*) AS n FROM pt_sessions WHERE membership_id = ? AND status = 'scheduled'", msId)!.n as number;

export function freezesOf(ctx: AppContext, msId: string): Row[] {
  return ctx.db.all<Row>('SELECT * FROM membership_freezes WHERE membership_id = ? ORDER BY from_day', msId);
}
export function frozenOn(ctx: AppContext, msId: string, day: string): Row | undefined {
  return ctx.db.get<Row>('SELECT * FROM membership_freezes WHERE membership_id = ? AND from_day <= ? AND until_day >= ?', msId, day, day);
}

/** Thành tiền của gói (khoản tiền gói / nâng gói còn hiệu lực, trừ phần ghi có giá trị gói cũ khi nâng). */
export function netOf(ctx: AppContext, msId: string): number {
  return ctx.db.get<Row>("SELECT COALESCE(SUM(net),0) AS s FROM fee_charges WHERE membership_id = ? AND status = 'open' AND kind IN ('plan','upgrade')", msId)!.s as number;
}

export function stateOf(ctx: AppContext, m: Row, day: string): MsState {
  if (m.status !== 'active') return m.status as MsState;
  if (m.start_day > day) return 'pending';
  if (m.end_day < day) return 'expired';
  if (frozenOn(ctx, m.id, day)) return 'frozen';
  if (m.kind !== 'time' && usedOf(ctx, m.id) >= m.visits_total) return 'used_up';
  return 'valid';
}

/**
 * BR-07: gói có dùng được vào ngày `day` ở chi nhánh `branchId` không. Trả lý do bị chặn, null = dùng được.
 * `forClass`: đặt lớp nhóm cần gói cho phép lớp; `allowUsedUp`: cho vào lại trong ngày dù vừa dùng lượt cuối.
 */
export function blockReason(ctx: AppContext, m: Row, day: string, branchId: string | null, opts: { forClass?: boolean; allowUsedUp?: boolean } = {}): string | null {
  if (m.status !== 'active') return 'Gói đã kết thúc';
  if (m.start_day > day) return `Gói chưa kích hoạt (từ ${m.start_day})`;
  if (m.end_day < day) return `Gói hết hạn ngày ${m.end_day}`;
  const f = frozenOn(ctx, m.id, day);
  if (f) return `Gói đang bảo lưu đến ${f.until_day}`;
  if (m.branch_id && branchId && m.branch_id !== branchId) return 'Gói không được vào chi nhánh này';
  if (opts.forClass && !m.allow_classes) return 'Gói không gồm lớp nhóm';
  if (opts.forClass && m.kind === 'pt') return 'Gói PT không dùng để đặt lớp nhóm';
  if (m.kind === 'visits' && !opts.allowUsedUp && usedOf(ctx, m.id) >= m.visits_total) return 'Gói đã hết buổi';
  return null;
}

const MS_SQL = `SELECT e.*, s.name AS member_name, s.code AS member_code, t.name AS trainer_name, x.name AS seller_name
  FROM memberships e JOIN members s ON s.id = e.member_id LEFT JOIN staff t ON t.id = e.trainer_id LEFT JOIN staff x ON x.id = e.seller_id`;

export function msDto(ctx: AppContext, r: Row, today = shopDay(ctx)): MembershipDto {
  const used = r.kind === 'time' ? 0 : usedOf(ctx, r.id);
  const net = netOf(ctx, r.id);
  const fr = freezesOf(ctx, r.id);
  return {
    id: r.id,
    code: r.code,
    memberId: r.member_id,
    memberName: r.member_name,
    memberCode: r.member_code,
    planId: r.plan_id,
    planName: r.plan_name,
    kind: r.kind,
    branchId: r.branch_id ?? null,
    allowClasses: !!r.allow_classes,
    price: r.price,
    net,
    visitsTotal: r.visits_total,
    visitsUsed: used,
    visitsLeft: r.kind === 'time' ? null : Math.max(0, r.visits_total - used),
    ptScheduled: r.kind === 'pt' ? ptScheduledOf(ctx, r.id) : 0,
    startDay: r.start_day,
    endDay: r.end_day,
    status: r.status,
    state: stateOf(ctx, r, today),
    freezeDaysUsed: fr.reduce((a, f) => a + (f.days as number), 0),
    maxFreezeDays: r.max_freeze_days,
    freezes: fr.map((f) => ({ id: f.id, from: f.from_day, until: f.until_day, days: f.days, reason: f.reason })),
    trainerId: r.trainer_id ?? null,
    trainerName: r.trainer_name ?? null,
    sellerId: r.seller_id ?? null,
    sellerName: r.seller_name ?? null,
    commission: r.commission,
    fromMembershipId: r.from_membership_id ?? null,
    toMembershipId: r.to_membership_id ?? null,
    endReason: r.end_reason ?? null,
    remainingValue: r.status === 'active' ? remainingValue({ kind: r.kind, net, startDay: r.start_day, endDay: r.end_day, visitsTotal: r.visits_total, visitsUsed: used, today }) : 0,
    createdAt: r.created_at,
  };
}

export const getMsDto = (ctx: AppContext, id: string): MembershipDto => msDto(ctx, ctx.db.get<Row>(`${MS_SQL} WHERE e.id = ?`, id)!);

export function loadMs(ctx: AppContext, actor: Actor, id: string): Row {
  const r = ctx.db.get<Row>('SELECT e.*, s.branch_id AS member_branch FROM memberships e JOIN members s ON s.id = e.member_id WHERE e.id = ?', id);
  if (!r) throw notFound('Gói tập');
  assertBranch(actor, r.member_branch);
  return r;
}

export function listMemberships(ctx: AppContext, actor: Actor, q: { memberId?: string; state?: string; expiringDays?: number }): MembershipDto[] {
  requirePerm(actor, 'member.view');
  const today = shopDay(ctx);
  const rows = ctx.db.all<Row>(
    `${MS_SQL} WHERE (? IS NULL OR e.member_id = ?) AND (? IS NULL OR s.branch_id = ? OR s.branch_id IS NULL)
     AND (? IS NULL OR (e.status = 'active' AND e.end_day >= ? AND e.end_day <= ?))
     ORDER BY e.status = 'active' DESC, e.end_day DESC, e.created_at DESC LIMIT 2000`,
    q.memberId ?? null,
    q.memberId ?? null,
    actor.branchId,
    actor.branchId,
    q.expiringDays ?? null,
    today,
    addDays(today, q.expiringDays ?? 0),
  );
  return rows.map((r) => msDto(ctx, r, today)).filter((m) => !q.state || m.state === q.state);
}

/** BR-37: gói còn hiệu lực sắp hết hạn hoặc sắp hết buổi (≤ 2 buổi). */
export function expiring(ctx: AppContext, actor: Actor): MembershipDto[] {
  requirePerm(actor, 'member.view');
  const today = shopDay(ctx);
  const days = getPolicy(ctx).expiryRemindDays;
  const rows = ctx.db.all<Row>(
    `${MS_SQL} WHERE e.status = 'active' AND e.start_day <= ? AND e.end_day >= ? AND (? IS NULL OR s.branch_id = ? OR s.branch_id IS NULL)
     AND NOT EXISTS (SELECT 1 FROM memberships n WHERE n.member_id = e.member_id AND n.status = 'active' AND n.kind = e.kind AND n.start_day > e.start_day)`,
    today,
    today,
    actor.branchId,
    actor.branchId,
  );
  return rows
    .map((r) => msDto(ctx, r, today))
    .filter((m) => m.endDay <= addDays(today, days) || (m.visitsLeft !== null && m.visitsLeft <= 2))
    .sort((a, b) => a.endDay.localeCompare(b.endDay));
}

function loadPlan(ctx: AppContext, id: string): Row {
  const p = ctx.db.get<Row>('SELECT * FROM plans WHERE id = ?', id);
  if (!p) throw notFound('Gói tập');
  if (!p.active) throw conflict('PLAN_INACTIVE', 'Gói này đã ngừng bán');
  return p;
}

function checkStaff(ctx: AppContext, id: string | null, trainer = false): Row | null {
  if (!id) return null;
  const s = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ? AND active = 1', id);
  if (!s || (trainer && !s.is_trainer)) throw notFound(trainer ? 'Huấn luyện viên' : 'Nhân sự');
  return s;
}

interface NewMs {
  clientKey: string;
  memberId: string;
  plan: Row;
  startDay: string;
  endDay: string;
  visitsTotal: number;
  visitsCarried: number;
  price: number;
  trainerId: string | null;
  sellerId: string | null;
  saleAmount: number;
  commission: number;
  fromId: string | null;
  origin: 'sale' | 'transfer' | 'upgrade';
  note: string;
}
function insertMs(ctx: AppContext, actor: Actor, n: NewMs): string {
  const id = uuidv7();
  const today = shopDay(ctx);
  const code = nextCode(ctx.db, 'memberships', `GT${compactDay(today).slice(0, 4)}`, 4);
  const now = ctx.now();
  ctx.db.run(
    `INSERT INTO memberships(id, code, member_id, plan_id, plan_name, kind, branch_id, allow_classes, price, visits_total, visits_carried, start_day, end_day,
     max_freeze_days, status, trainer_id, seller_id, sale_amount, commission, sale_day, from_membership_id, origin, note, client_key, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    code,
    n.memberId,
    n.plan.id,
    n.plan.name,
    n.plan.kind,
    n.plan.branch_id ?? null,
    n.plan.allow_classes,
    n.price,
    n.visitsTotal,
    n.visitsCarried,
    n.startDay,
    n.endDay,
    n.plan.max_freeze_days,
    n.trainerId,
    n.sellerId,
    n.saleAmount,
    n.commission,
    today,
    n.fromId,
    n.origin,
    n.note,
    n.clientKey,
    actor.userId,
    now,
    now,
  );
  ctx.db.run("UPDATE members SET status = 'active', updated_at = ? WHERE id = ? AND status <> 'active'", now, n.memberId);
  return id;
}

/** BR-02/03/04/05/12: bán gói (cũng là gia hạn: chọn ngày kích hoạt nối tiếp gói đang dùng). */
export function sell(ctx: AppContext, actor: Actor, i: z.infer<typeof SellInput>): MembershipDto {
  requirePerm(actor, 'membership.sell');
  const dup = ctx.db.get<Row>('SELECT id FROM memberships WHERE client_key = ?', i.clientKey);
  if (dup) return getMsDto(ctx, dup.id);
  let id = '';
  ctx.db.tx(() => {
    const mem = loadMember(ctx, actor, i.memberId);
    const plan = loadPlan(ctx, i.planId);
    const today = shopDay(ctx);
    const start = i.startDay ?? today;
    if (start < today) throw badRequest('Ngày kích hoạt không được trước hôm nay');
    if (start > addDays(today, 365)) throw badRequest('Ngày kích hoạt quá xa');
    const trainer = checkStaff(ctx, i.trainerId, true);
    if (plan.kind !== 'pt' && trainer) throw badRequest('Chỉ gói PT mới có PT phụ trách');
    const seller = checkStaff(ctx, i.sellerId);
    assertDiscountAllowed(ctx, actor, plan.price, i.discount, i.discountReason);
    const net = plan.price - i.discount;
    id = insertMs(ctx, actor, {
      clientKey: i.clientKey,
      memberId: mem.id,
      plan,
      startDay: start,
      endDay: endDayOf(start, plan.days),
      visitsTotal: plan.visits,
      visitsCarried: 0,
      price: plan.price,
      trainerId: trainer?.id ?? null,
      sellerId: seller?.id ?? null,
      saleAmount: net,
      commission: seller ? commissionOf(net, seller.sale_percent) : 0,
      fromId: null,
      origin: 'sale',
      note: i.note,
    });
    addCharge(ctx, actor, { memberId: mem.id, membershipId: id, kind: 'plan', amount: plan.price, discount: i.discount, discountReason: i.discountReason, note: plan.name, day: today });
    ctx.audit(actor, 'membership.sell', 'membership', id, { ...i, plan: plan.name, price: plan.price, net });
  });
  ctx.notify('members', 'fees');
  return getMsDto(ctx, id);
}

/** Lịch tương lai của gói: đặt chỗ lớp còn hiệu lực, buổi PT đã hẹn. */
function futureBookings(ctx: AppContext, msId: string, from: string, to = '9999-12-31'): Row[] {
  return ctx.db.all<Row>(
    "SELECT b.id FROM class_bookings b JOIN class_sessions s ON s.id = b.session_id WHERE b.membership_id = ? AND b.status = 'booked' AND s.day >= ? AND s.day <= ?",
    msId,
    from,
    to,
  );
}
function futurePt(ctx: AppContext, msId: string, from: string, to = '9999-12-31'): Row[] {
  return ctx.db.all<Row>("SELECT id FROM pt_sessions WHERE membership_id = ? AND status = 'scheduled' AND day >= ? AND day <= ?", msId, from, to);
}
function cancelBookings(ctx: AppContext, actor: Actor, ids: Row[], reason: string): void {
  const now = ctx.now();
  for (const b of ids) ctx.db.run("UPDATE class_bookings SET status='cancelled', cancel_reason=?, cancelled_by=?, cancelled_at=? WHERE id=?", reason, actor.userId, now, b.id);
}

/** BR-11: bảo lưu. Tổng ngày ≤ mức của gói; hạn gói lùi thêm đúng số ngày bảo lưu; check-in bị chặn trong khoảng đó. */
export function freeze(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof FreezeInput>): MembershipDto {
  requirePerm(actor, 'membership.manage');
  ctx.db.tx(() => {
    const m = loadMs(ctx, actor, id);
    if (m.status !== 'active') throw conflict('MS_ENDED', 'Gói đã kết thúc');
    const today = shopDay(ctx);
    if (i.from < today) throw badRequest('Không bảo lưu lùi ngày');
    if (i.from > m.end_day) throw badRequest('Ngày bắt đầu bảo lưu sau ngày hết hạn của gói');
    const days = daysBetween(i.from, i.until) + 1;
    const used = freezesOf(ctx, id).reduce((a, f) => a + (f.days as number), 0);
    if (!m.max_freeze_days) throw conflict('FREEZE_NOT_ALLOWED', 'Gói này không cho bảo lưu');
    if (used + days > m.max_freeze_days) throw conflict('FREEZE_LIMIT', `Gói chỉ được bảo lưu tối đa ${m.max_freeze_days} ngày (đã dùng ${used})`);
    if (ctx.db.get('SELECT 1 FROM membership_freezes WHERE membership_id = ? AND from_day <= ? AND until_day >= ?', id, i.until, i.from)) throw conflict('FREEZE_OVERLAP', 'Trùng khoảng bảo lưu đã có');
    if (futurePt(ctx, id, i.from, i.until).length) throw conflict('HAS_SCHEDULE', 'Gói có buổi PT đã hẹn trong thời gian bảo lưu, hủy hoặc dời lịch trước');
    cancelBookings(ctx, actor, futureBookings(ctx, id, i.from, i.until), `Bảo lưu: ${i.reason}`);
    ctx.db.run(
      'INSERT INTO membership_freezes(id, membership_id, from_day, until_day, days, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      i.from,
      i.until,
      days,
      i.reason,
      actor.userId,
      ctx.now(),
    );
    const end = addDays(m.end_day, days);
    ctx.db.run('UPDATE memberships SET end_day = ?, updated_at = ? WHERE id = ?', end, ctx.now(), id);
    ctx.audit(actor, 'membership.freeze', 'membership', id, { ...i, days, endBefore: m.end_day, endAfter: end });
  });
  ctx.notify('members', 'checkins');
  return getMsDto(ctx, id);
}

/** BR-11: tập lại sớm: trả số ngày bảo lưu chưa dùng (hạn gói rút lại tương ứng). */
export function unfreeze(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof UnfreezeInput>): MembershipDto {
  requirePerm(actor, 'membership.manage');
  ctx.db.tx(() => {
    const m = loadMs(ctx, actor, id);
    const day = i.day ?? shopDay(ctx);
    const f = ctx.db.get<Row>('SELECT * FROM membership_freezes WHERE membership_id = ? AND until_day >= ? ORDER BY from_day LIMIT 1', id, day);
    if (!f) throw conflict('NOT_FROZEN', 'Gói không có bảo lưu từ ngày này');
    let returned: number;
    if (f.from_day >= day) {
      returned = f.days as number;
      ctx.db.run('DELETE FROM membership_freezes WHERE id = ?', f.id);
    } else {
      const until = addDays(day, -1);
      const days = daysBetween(f.from_day, until) + 1;
      returned = (f.days as number) - days;
      ctx.db.run('UPDATE membership_freezes SET until_day = ?, days = ? WHERE id = ?', until, days, f.id);
    }
    const end = addDays(m.end_day, -returned);
    ctx.db.run('UPDATE memberships SET end_day = ?, updated_at = ? WHERE id = ?', end, ctx.now(), id);
    ctx.audit(actor, 'membership.unfreeze', 'membership', id, { day, returned, endBefore: m.end_day, endAfter: end });
  });
  ctx.notify('members', 'checkins');
  return getMsDto(ctx, id);
}

function assertTransferable(ctx: AppContext, m: Row, today: string): void {
  const st = stateOf(ctx, m, today);
  if (st !== 'valid' && st !== 'pending') throw conflict('MS_NOT_VALID', 'Chỉ chuyển / nâng được gói đang hiệu lực hoặc chưa kích hoạt');
}

/** BR-14: chuyển nhượng gói cho hội viên khác: giữ hạn và số buổi còn lại, thu phí chuyển nhượng. */
export function transfer(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof TransferInput>): MembershipDto {
  requirePerm(actor, 'membership.manage');
  const dup = ctx.db.get<Row>('SELECT id FROM memberships WHERE client_key = ?', i.clientKey);
  if (dup) return getMsDto(ctx, dup.id);
  let nid = '';
  ctx.db.tx(() => {
    const m = loadMs(ctx, actor, id);
    const today = shopDay(ctx);
    assertTransferable(ctx, m, today);
    const to = loadMember(ctx, actor, i.toMemberId);
    if (to.id === m.member_id) throw badRequest('Chọn hội viên nhận khác người đang giữ gói');
    if (futurePt(ctx, id, today).length) throw conflict('HAS_SCHEDULE', 'Gói còn buổi PT đã hẹn, hủy lịch trước khi chuyển nhượng');
    cancelBookings(ctx, actor, futureBookings(ctx, id, today), `Chuyển nhượng: ${i.reason}`);
    const plan = ctx.db.get<Row>('SELECT * FROM plans WHERE id = ?', m.plan_id)!;
    nid = insertMs(ctx, actor, {
      clientKey: i.clientKey,
      memberId: to.id,
      plan: { ...plan, name: m.plan_name, kind: m.kind, branch_id: m.branch_id, allow_classes: m.allow_classes, max_freeze_days: Math.max(0, m.max_freeze_days - freezesOf(ctx, id).reduce((a, f) => a + (f.days as number), 0)) },
      startDay: m.start_day > today ? m.start_day : today,
      endDay: m.end_day,
      visitsTotal: m.visits_total,
      visitsCarried: m.kind === 'time' ? 0 : usedOf(ctx, id),
      price: m.price,
      trainerId: m.trainer_id,
      sellerId: null,
      saleAmount: 0,
      commission: 0,
      fromId: id,
      origin: 'transfer',
      note: i.reason,
    });
    const now = ctx.now();
    ctx.db.run("UPDATE memberships SET status='transferred', to_membership_id=?, end_reason=?, ended_at=?, updated_at=? WHERE id=?", nid, i.reason, now, now, id);
    if (i.fee > 0)
      addCharge(ctx, actor, {
        memberId: i.feePayer === 'from' ? m.member_id : to.id,
        membershipId: i.feePayer === 'from' ? id : nid,
        kind: 'transfer_fee',
        amount: i.fee,
        discount: 0,
        discountReason: '',
        note: `${m.code} → ${to.code}`,
        day: today,
      });
    ctx.audit(actor, 'membership.transfer', 'membership', id, { to: to.id, newId: nid, fee: i.fee, payer: i.feePayer, reason: i.reason });
  });
  ctx.notify('members', 'fees', 'schedule');
  return getMsDto(ctx, nid);
}

/**
 * BR-13: nâng gói: ghi có giá trị còn lại của gói cũ, lập phải thu giá gói mới; khách trả phần chênh.
 * Gói mới bắt đầu hôm nay (hoặc ngày kích hoạt của gói cũ nếu chưa kích hoạt). Không cho đổi xuống gói rẻ hơn phần còn lại.
 */
export function upgrade(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof UpgradeInput>): MembershipDto {
  requirePerm(actor, 'membership.manage');
  const dup = ctx.db.get<Row>('SELECT id FROM memberships WHERE client_key = ?', i.clientKey);
  if (dup) return getMsDto(ctx, dup.id);
  let nid = '';
  ctx.db.tx(() => {
    const m = loadMs(ctx, actor, id);
    const today = shopDay(ctx);
    assertTransferable(ctx, m, today);
    const plan = loadPlan(ctx, i.planId);
    if (plan.id === m.plan_id) throw badRequest('Chọn gói khác gói đang dùng');
    const old = getMsDto(ctx, id);
    assertDiscountAllowed(ctx, actor, plan.price, i.discount, i.discountReason);
    const diff = plan.price - i.discount - old.remainingValue;
    if (diff < 0) throw conflict('DOWNGRADE', 'Gói mới rẻ hơn giá trị còn lại của gói cũ, chỉ nâng lên gói cao hơn');
    const pts = futurePt(ctx, id, today);
    if (pts.length && plan.kind !== 'pt') throw conflict('HAS_SCHEDULE', 'Gói còn buổi PT đã hẹn, hủy lịch trước khi đổi sang gói không có PT');
    const trainer = checkStaff(ctx, i.trainerId ?? (plan.kind === 'pt' ? m.trainer_id : null), true);
    if (plan.kind !== 'pt' && trainer) throw badRequest('Chỉ gói PT mới có PT phụ trách');
    const seller = checkStaff(ctx, i.sellerId ?? m.seller_id);
    const start = m.start_day > today ? m.start_day : today;
    nid = insertMs(ctx, actor, {
      clientKey: i.clientKey,
      memberId: m.member_id,
      plan,
      startDay: start,
      endDay: endDayOf(start, plan.days),
      visitsTotal: plan.visits,
      visitsCarried: 0,
      price: plan.price,
      trainerId: trainer?.id ?? null,
      sellerId: seller?.id ?? null,
      saleAmount: diff,
      commission: seller ? commissionOf(diff, seller.sale_percent) : 0,
      fromId: id,
      origin: 'upgrade',
      note: i.reason,
    });
    const now = ctx.now();
    ctx.db.run("UPDATE memberships SET status='upgraded', to_membership_id=?, end_reason=?, ended_at=?, updated_at=? WHERE id=?", nid, i.reason, now, now, id);
    if (old.remainingValue > 0)
      addCharge(ctx, actor, { memberId: m.member_id, membershipId: id, kind: 'credit', amount: -old.remainingValue, discount: 0, discountReason: '', note: `Giá trị còn lại ${m.code} khi nâng gói`, day: today, refType: 'membership', refId: nid });
    addCharge(ctx, actor, { memberId: m.member_id, membershipId: nid, kind: 'upgrade', amount: plan.price, discount: i.discount, discountReason: i.discountReason, note: `${m.plan_name} → ${plan.name}`, day: today });
    // Lịch tương lai chuyển sang gói mới
    for (const p of pts) ctx.db.run('UPDATE pt_sessions SET membership_id = ?, updated_at = ? WHERE id = ?', nid, now, p.id);
    const books = futureBookings(ctx, id, today);
    if (plan.allow_classes && plan.kind !== 'pt') for (const b of books) ctx.db.run('UPDATE class_bookings SET membership_id = ? WHERE id = ?', nid, b.id);
    else cancelBookings(ctx, actor, books, 'Gói mới không gồm lớp nhóm');
    ctx.audit(actor, 'membership.upgrade', 'membership', id, { newId: nid, plan: plan.name, remaining: old.remainingValue, diff, reason: i.reason });
  });
  ctx.notify('members', 'fees', 'schedule');
  return getMsDto(ctx, nid);
}

/** BR-15: hủy gói: ghi có giá trị còn lại × tỷ lệ hoàn (chính sách), hủy lịch tương lai; hoàn tiền mặt qua phiếu hoàn (BR-27). */
export function cancelMs(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof MsCancelInput>): MembershipDto {
  requirePerm(actor, 'membership.cancel');
  ctx.db.tx(() => {
    const m = loadMs(ctx, actor, id);
    if (m.status !== 'active') throw conflict('MS_ENDED', 'Gói đã kết thúc');
    const today = shopDay(ctx);
    const pct = i.refundPercent ?? getPolicy(ctx).refundPercent;
    const value = getMsDto(ctx, id).remainingValue;
    const credit = Math.round((value * pct) / 100);
    const now = ctx.now();
    cancelBookings(ctx, actor, futureBookings(ctx, id, today), `Hủy gói: ${i.reason}`);
    for (const p of futurePt(ctx, id, today))
      ctx.db.run("UPDATE pt_sessions SET status='cancelled', cancel_reason=?, cancelled_by=?, cancelled_at=?, updated_at=? WHERE id=?", `Hủy gói: ${i.reason}`, actor.userId, now, now, p.id);
    ctx.db.run("UPDATE memberships SET status='cancelled', end_reason=?, ended_at=?, updated_at=? WHERE id=?", i.reason, now, now, id);
    if (credit > 0)
      addCharge(ctx, actor, { memberId: m.member_id, membershipId: id, kind: 'credit', amount: -credit, discount: 0, discountReason: '', note: `Hoàn ${pct}% giá trị còn lại khi hủy gói`, day: today });
    ctx.audit(actor, 'membership.cancel', 'membership', id, { reason: i.reason, remaining: value, percent: pct, credit });
  });
  ctx.notify('members', 'fees', 'schedule');
  return getMsDto(ctx, id);
}
