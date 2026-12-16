// SPDX-License-Identifier: GPL-3.0-or-later
// Hội viên, thẻ / QR, chỉ số cơ thể tự nguyện (docs/02-dac-ta.md mục 3).
import type { z } from 'zod';
import { normalizeSearch, type CardInput, type MemberDetailDto, type MemberDto, type MemberInput, type MetricDto, type MetricInput } from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { conflict, notFound } from '../core/errors.ts';
import { nextCode } from '../core/codes.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { assertBranch } from './scope.ts';
import { chargesOf, paymentsOf, totalsOf } from './fees.ts';
import { listMemberships, stateOf } from './memberships.ts';
import { checkinsOf } from './checkins.ts';
import { bookingsOf } from './classes.ts';
import { ptOf } from './pt.ts';
import { salesOf } from './retail.ts';
import { rentalsOf } from './lockers.ts';

const searchText = (i: { name: string; phone: string; email: string; emergencyPhone: string }, code: string, card: string) =>
  normalizeSearch([code, card, i.name, i.phone, i.email, i.emergencyPhone].join(' '));

export function memberDto(ctx: AppContext, r: Row, today = shopDay(ctx)): MemberDto {
  const plans = ctx.db.all<Row>("SELECT * FROM memberships WHERE member_id = ? AND status = 'active' AND end_day >= ? ORDER BY end_day", r.id, today);
  const live = plans.filter((m) => ['valid', 'frozen', 'pending'].includes(stateOf(ctx, m, today)));
  return {
    id: r.id,
    code: r.code,
    cardCode: r.card_code,
    name: r.name,
    gender: r.gender,
    birthDay: r.birth_day,
    phone: r.phone,
    email: r.email,
    emergencyName: r.emergency_name,
    emergencyPhone: r.emergency_phone,
    branchId: r.branch_id,
    source: r.source,
    metricsConsent: !!r.metrics_consent,
    status: r.status,
    note: r.note,
    balance: totalsOf(ctx, r.id).balance,
    activePlans: live.map((m) => m.plan_name as string),
    validUntil: live.length ? (live[live.length - 1]!.end_day as string) : null,
    createdAt: r.created_at,
  };
}

/** Tìm theo tên không dấu, mã, mã thẻ, số điện thoại. */
export function searchMembers(ctx: AppContext, actor: Actor, q: { q?: string; status?: string; all?: boolean; limit?: number }): Row[] {
  const needle = normalizeSearch(q.q ?? '');
  const digits = (q.q ?? '').replace(/\D/g, '');
  return ctx.db.all<Row>(
    `SELECT * FROM members WHERE (? IS NULL OR branch_id = ? OR branch_id IS NULL) AND (? IS NULL OR status = ?)
     AND (? = '' OR search_text LIKE ? OR (? <> '' AND (phone LIKE ? OR emergency_phone LIKE ?)))
     ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'lead' THEN 1 ELSE 2 END, name COLLATE NOCASE LIMIT ?`,
    actor.branchId,
    actor.branchId,
    q.status || null,
    q.status || null,
    needle,
    `%${needle}%`,
    digits.length >= 3 ? digits : '',
    `%${digits}%`,
    `%${digits}%`,
    q.all ? 100000 : (q.limit ?? 500),
  );
}

export function listMembers(ctx: AppContext, actor: Actor, q: { q?: string; status?: string; all?: boolean }): MemberDto[] {
  requirePerm(actor, 'member.view');
  const today = shopDay(ctx);
  return searchMembers(ctx, actor, q).map((r) => memberDto(ctx, r, today));
}

export function loadMemberRow(ctx: AppContext, actor: Actor, id: string): Row {
  const r = ctx.db.get<Row>('SELECT * FROM members WHERE id = ?', id);
  if (!r) throw notFound('Hội viên');
  assertBranch(actor, r.branch_id);
  return r;
}

export function saveMember(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof MemberInput>): MemberDto {
  requirePerm(actor, 'member.manage');
  const branchId = actor.branchId ?? i.branchId;
  assertBranch(actor, branchId);
  if (branchId && !ctx.db.get('SELECT 1 FROM branches WHERE id = ?', branchId)) throw notFound('Chi nhánh');
  const now = ctx.now();
  const mid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = loadMemberRow(ctx, actor, id);
      ctx.db.run(
        `UPDATE members SET name=?, gender=?, birth_day=?, phone=?, email=?, emergency_name=?, emergency_phone=?, branch_id=?, source=?, metrics_consent=?, status=?, note=?,
         search_text=?, updated_at=? WHERE id=?`,
        i.name,
        i.gender,
        i.birthDay,
        i.phone,
        i.email,
        i.emergencyName,
        i.emergencyPhone,
        branchId,
        i.source,
        i.metricsConsent ? 1 : 0,
        i.status,
        i.note,
        searchText(i, cur.code, cur.card_code),
        now,
        id,
      );
      ctx.audit(actor, 'member.update', 'member', id, { before: cur, after: i });
    } else {
      const code = nextCode(ctx.db, 'members', 'HV', 5);
      ctx.db.run(
        `INSERT INTO members(id, code, card_code, name, gender, birth_day, phone, email, emergency_name, emergency_phone, branch_id, source, metrics_consent, status, note,
         search_text, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        mid,
        code,
        code,
        i.name,
        i.gender,
        i.birthDay,
        i.phone,
        i.email,
        i.emergencyName,
        i.emergencyPhone,
        branchId,
        i.source,
        i.metricsConsent ? 1 : 0,
        i.status,
        i.note,
        searchText(i, code, code),
        actor.userId,
        now,
        now,
      );
      ctx.audit(actor, 'member.create', 'member', mid, i);
    }
  });
  ctx.notify('members');
  return memberDto(ctx, ctx.db.get<Row>('SELECT * FROM members WHERE id = ?', mid)!);
}

/** BR-06: đổi mã thẻ (mất thẻ, phát thẻ mới): mã cũ hết dùng được, ghi nhật ký. */
export function changeCard(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CardInput>): MemberDto {
  requirePerm(actor, 'member.manage');
  ctx.db.tx(() => {
    const cur = loadMemberRow(ctx, actor, id);
    if (ctx.db.get('SELECT 1 FROM members WHERE card_code = ? AND id <> ?', i.cardCode, id)) throw conflict('CARD_TAKEN', 'Mã thẻ đã gắn với hội viên khác');
    const st = normalizeSearch([cur.code, i.cardCode, cur.name, cur.phone, cur.email, cur.emergency_phone].join(' '));
    ctx.db.run('UPDATE members SET card_code = ?, search_text = ?, updated_at = ? WHERE id = ?', i.cardCode, st, ctx.now(), id);
    ctx.audit(actor, 'member.card', 'member', id, { before: cur.card_code, after: i.cardCode, reason: i.reason });
  });
  ctx.notify('members');
  return memberDto(ctx, ctx.db.get<Row>('SELECT * FROM members WHERE id = ?', id)!);
}

// ---------- chỉ số cơ thể (BR-38: chỉ ghi khi hội viên đồng ý)
const metricDto = (r: Row): MetricDto => ({ id: r.id, day: r.day, weight: r.weight, bodyFat: r.body_fat, muscle: r.muscle, waist: r.waist, note: r.note, createdBy: r.user_name ?? null });
const metricsOf = (ctx: AppContext, memberId: string): MetricDto[] =>
  ctx.db
    .all<Row>('SELECT m.*, u.full_name AS user_name FROM body_metrics m LEFT JOIN users u ON u.id = m.created_by WHERE m.member_id = ? AND m.deleted_at IS NULL ORDER BY m.day DESC', memberId)
    .map(metricDto);

export function addMetric(ctx: AppContext, actor: Actor, memberId: string, i: z.infer<typeof MetricInput>): MetricDto[] {
  requirePerm(actor, 'member.manage');
  ctx.db.tx(() => {
    const m = loadMemberRow(ctx, actor, memberId);
    if (!m.metrics_consent) throw conflict('NO_CONSENT', 'Hội viên chưa đồng ý ghi chỉ số cơ thể');
    const id = uuidv7();
    ctx.db.run(
      'INSERT INTO body_metrics(id, member_id, day, weight, body_fat, muscle, waist, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id,
      memberId,
      i.day,
      i.weight ?? null,
      i.bodyFat ?? null,
      i.muscle ?? null,
      i.waist ?? null,
      i.note,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'metric.add', 'body_metric', id, { memberId });
  });
  return metricsOf(ctx, memberId);
}

export function deleteMetric(ctx: AppContext, actor: Actor, id: string): void {
  requirePerm(actor, 'member.manage');
  const r = ctx.db.get<Row>('SELECT * FROM body_metrics WHERE id = ? AND deleted_at IS NULL', id);
  if (!r) throw notFound('Chỉ số');
  loadMemberRow(ctx, actor, r.member_id);
  ctx.db.tx(() => {
    ctx.db.run('UPDATE body_metrics SET deleted_at = ? WHERE id = ?', ctx.now(), id);
    ctx.audit(actor, 'metric.delete', 'body_metric', id, { memberId: r.member_id });
  });
}

export function memberDetail(ctx: AppContext, actor: Actor, id: string): MemberDetailDto {
  requirePerm(actor, 'member.view');
  const r = loadMemberRow(ctx, actor, id);
  const showFees = ['owner', 'manager', 'frontdesk', 'cashier'].includes(actor.role);
  return {
    member: memberDto(ctx, r),
    memberships: listMemberships(ctx, { ...actor, branchId: null }, { memberId: id }),
    charges: showFees ? chargesOf(ctx, id) : [],
    payments: showFees ? paymentsOf(ctx, id) : [],
    checkins: checkinsOf(ctx, id),
    bookings: bookingsOf(ctx, id),
    pt: ptOf(ctx, id),
    metrics: r.metrics_consent ? metricsOf(ctx, id) : [],
    lockers: rentalsOf(ctx, id),
    sales: showFees ? salesOf(ctx, id) : [],
    totals: showFees ? totalsOf(ctx, id) : { charged: 0, paid: 0, refunded: 0, balance: 0 },
  };
}
