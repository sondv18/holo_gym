// SPDX-License-Identifier: GPL-3.0-or-later
// Thu tiền & công nợ (docs/02-dac-ta.md mục 8: BR-25..28). Công nợ = phải thu − đã thu + đã hoàn.
import type { z } from 'zod';
import {
  normalizeSearch,
  roleCan,
  type AdjustInput,
  type ChargeDto,
  type ChargeKind,
  type DebtRowDto,
  type PaymentDto,
  type ReceiptInput,
  type RefundInput,
  type VoidInput,
} from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { compactDay, nextCode } from '../core/codes.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { getPolicy } from './policy.ts';
import { assertBranch } from './scope.ts';

// ---------- giảm giá (BR-04)
export function assertDiscountAllowed(ctx: AppContext, actor: Actor, gross: number, discount: number, reason: string): void {
  if (!discount) return;
  if (discount > gross) throw badRequest('Giảm giá lớn hơn số tiền');
  if (!reason.trim()) throw badRequest('Nhập lý do giảm giá');
  const max = getPolicy(ctx).maxDiscountPercent;
  if (discount * 100 > gross * max && !roleCan(actor.role, 'fee.discount_any')) throw forbidden(`Giảm quá ${max}% cần quản lý duyệt`);
}

// ---------- khoản phải thu
export interface NewCharge {
  memberId: string;
  membershipId: string | null;
  kind: ChargeKind;
  amount: number;
  discount: number;
  discountReason: string;
  note: string;
  day: string;
  refType?: string | null;
  refId?: string | null;
}
export function addCharge(ctx: AppContext, actor: Actor, c: NewCharge): string {
  const id = uuidv7();
  ctx.db.run(
    `INSERT INTO fee_charges(id, member_id, membership_id, kind, amount, discount, discount_reason, net, note, ref_type, ref_id, day, status, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'open',?,?)`,
    id,
    c.memberId,
    c.membershipId,
    c.kind,
    c.amount,
    c.discount,
    c.discountReason,
    c.amount - c.discount,
    c.note,
    c.refType ?? null,
    c.refId ?? null,
    c.day,
    actor.userId,
    ctx.now(),
  );
  ctx.audit(actor, 'charge.create', 'fee_charge', id, c);
  return id;
}

const CHARGE_SQL = `SELECT f.*, e.code AS membership_code, u.full_name AS user_name FROM fee_charges f
  LEFT JOIN memberships e ON e.id = f.membership_id LEFT JOIN users u ON u.id = f.created_by`;
export function chargeDto(r: Row): ChargeDto {
  return {
    id: r.id,
    memberId: r.member_id,
    membershipId: r.membership_id,
    membershipCode: r.membership_code ?? null,
    kind: r.kind,
    amount: r.amount,
    discount: r.discount,
    discountReason: r.discount_reason,
    net: r.net,
    note: r.note,
    day: r.day,
    status: r.status,
    voidReason: r.void_reason,
    createdBy: r.user_name ?? null,
    createdAt: r.created_at,
  };
}
export const chargesOf = (ctx: AppContext, memberId: string): ChargeDto[] => ctx.db.all<Row>(`${CHARGE_SQL} WHERE f.member_id = ? ORDER BY f.created_at DESC`, memberId).map(chargeDto);

export function loadMember(ctx: AppContext, actor: Actor, id: string): Row {
  const s = ctx.db.get<Row>('SELECT * FROM members WHERE id = ?', id);
  if (!s) throw notFound('Hội viên');
  assertBranch(actor, s.branch_id);
  return s;
}

/** BR-28: khoản điều chỉnh tăng / giảm, có lý do. */
export function adjust(ctx: AppContext, actor: Actor, i: z.infer<typeof AdjustInput>): ChargeDto {
  requirePerm(actor, 'fee.void');
  let id = '';
  ctx.db.tx(() => {
    loadMember(ctx, actor, i.memberId);
    if (i.membershipId && !ctx.db.get('SELECT 1 FROM memberships WHERE id = ? AND member_id = ?', i.membershipId, i.memberId)) throw notFound('Gói tập');
    id = addCharge(ctx, actor, { memberId: i.memberId, membershipId: i.membershipId, kind: 'adjust', amount: i.amount, discount: 0, discountReason: '', note: i.reason, day: shopDay(ctx) });
  });
  ctx.notify('fees');
  return chargeDto(ctx.db.get<Row>(`${CHARGE_SQL} WHERE f.id = ?`, id)!);
}

export function voidCharge(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VoidInput>): ChargeDto {
  requirePerm(actor, 'fee.void');
  ctx.db.tx(() => {
    const c = ctx.db.get<Row>('SELECT * FROM fee_charges WHERE id = ?', id);
    if (!c) throw notFound('Khoản phải thu');
    loadMember(ctx, actor, c.member_id);
    if (c.status !== 'open') throw conflict('ALREADY_VOID', 'Khoản này đã hủy');
    ctx.db.run("UPDATE fee_charges SET status='void', voided_by=?, voided_at=?, void_reason=? WHERE id=?", actor.userId, ctx.now(), i.reason, id);
    ctx.audit(actor, 'charge.void', 'fee_charge', id, { before: c, reason: i.reason });
  });
  ctx.notify('fees');
  return chargeDto(ctx.db.get<Row>(`${CHARGE_SQL} WHERE f.id = ?`, id)!);
}

// ---------- công nợ
export function totalsOf(ctx: AppContext, memberId: string): { charged: number; paid: number; refunded: number; balance: number } {
  const charged = ctx.db.get<Row>("SELECT COALESCE(SUM(net),0) AS s FROM fee_charges WHERE member_id = ? AND status = 'open'", memberId)!.s as number;
  const pay = (k: string) => ctx.db.get<Row>("SELECT COALESCE(SUM(amount),0) AS s FROM fee_payments WHERE member_id = ? AND status = 'done' AND kind = ?", memberId, k)!.s as number;
  const paid = pay('receipt');
  const refunded = pay('refund');
  return { charged, paid, refunded, balance: charged - paid + refunded };
}

const BAL_SQL = `SELECT s.id, s.code, s.name, s.phone, s.search_text,
  (SELECT COALESCE(SUM(net),0) FROM fee_charges f WHERE f.member_id = s.id AND f.status = 'open') AS charged,
  (SELECT COALESCE(SUM(amount),0) FROM fee_payments p WHERE p.member_id = s.id AND p.status = 'done' AND p.kind = 'receipt') AS paid,
  (SELECT COALESCE(SUM(amount),0) FROM fee_payments p WHERE p.member_id = s.id AND p.status = 'done' AND p.kind = 'refund') AS refunded
  FROM members s`;

export function listDebts(ctx: AppContext, actor: Actor, q: { q?: string; all?: boolean }): DebtRowDto[] {
  requirePerm(actor, 'fee.view');
  const needle = normalizeSearch(q.q ?? '');
  return ctx.db
    .all<Row>(`${BAL_SQL} WHERE (? IS NULL OR s.branch_id = ? OR s.branch_id IS NULL)`, actor.branchId, actor.branchId)
    .map((r) => ({ memberId: r.id, code: r.code, name: r.name, phone: r.phone, charged: r.charged, paid: r.paid, refunded: r.refunded, balance: r.charged - r.paid + r.refunded, st: r.search_text as string }))
    .filter((r) => (q.all ? r.charged || r.paid : r.balance !== 0) && (!needle || r.st.includes(needle)))
    .sort((a, b) => b.balance - a.balance)
    .map(({ st: _st, ...r }) => r);
}

// ---------- phiếu thu / phiếu hoàn
const PAY_SQL = `SELECT p.*, s.name AS member_name, s.code AS member_code, u.full_name AS user_name FROM fee_payments p
  JOIN members s ON s.id = p.member_id LEFT JOIN users u ON u.id = p.created_by`;
export function paymentDto(r: Row): PaymentDto {
  return {
    id: r.id,
    code: r.code,
    memberId: r.member_id,
    memberName: r.member_name,
    memberCode: r.member_code,
    kind: r.kind,
    day: r.day,
    method: r.method,
    amount: r.amount,
    note: r.note,
    status: r.status,
    voidReason: r.void_reason,
    createdBy: r.user_name ?? null,
    createdAt: r.created_at,
  };
}
export const getPayment = (ctx: AppContext, id: string): PaymentDto => paymentDto(ctx.db.get<Row>(`${PAY_SQL} WHERE p.id = ?`, id)!);
export const paymentsOf = (ctx: AppContext, memberId: string): PaymentDto[] => ctx.db.all<Row>(`${PAY_SQL} WHERE p.member_id = ? ORDER BY p.created_at DESC`, memberId).map(paymentDto);

/** Một phiếu thu / chi (để in lại). */
export function readPayment(ctx: AppContext, actor: Actor, id: string): PaymentDto {
  requirePerm(actor, 'fee.view');
  const r = ctx.db.get<Row>(`${PAY_SQL} WHERE p.id = ? AND (? IS NULL OR s.branch_id = ? OR s.branch_id IS NULL)`, id, actor.branchId, actor.branchId);
  if (!r) throw notFound();
  return paymentDto(r);
}

export function listPayments(ctx: AppContext, actor: Actor, from: string, to: string): PaymentDto[] {
  requirePerm(actor, 'fee.view');
  return ctx.db
    .all<Row>(`${PAY_SQL} WHERE p.day >= ? AND p.day <= ? AND (? IS NULL OR s.branch_id = ? OR s.branch_id IS NULL) ORDER BY p.created_at DESC LIMIT 2000`, from, to, actor.branchId, actor.branchId)
    .map(paymentDto);
}

function insertPayment(ctx: AppContext, actor: Actor, kind: 'receipt' | 'refund', p: { clientKey: string; memberId: string; membershipId: string | null; amount: number; method: string; note: string }): string {
  const day = shopDay(ctx);
  const id = uuidv7();
  const code = nextCode(ctx.db, 'fee_payments', `${kind === 'receipt' ? 'PT' : 'PC'}${compactDay(day)}`, 3);
  ctx.db.run(
    `INSERT INTO fee_payments(id, code, member_id, membership_id, kind, day, method, amount, note, client_key, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,'done',?,?)`,
    id,
    code,
    p.memberId,
    p.membershipId,
    kind,
    day,
    p.method,
    p.amount,
    p.note,
    p.clientKey,
    actor.userId,
    ctx.now(),
  );
  ctx.audit(actor, `payment.${kind}`, 'fee_payment', id, { ...p, code });
  return id;
}

/** BR-25: phiếu thu bất kỳ số tiền (thu đủ, đặt cọc, thu nhiều lần); BR-03: cùng client_key không thu hai lần. */
export function createReceipt(ctx: AppContext, actor: Actor, i: z.infer<typeof ReceiptInput>): PaymentDto {
  requirePerm(actor, 'fee.collect');
  const dup = ctx.db.get<Row>('SELECT id FROM fee_payments WHERE client_key = ?', i.clientKey);
  if (dup) return getPayment(ctx, dup.id);
  let id = '';
  ctx.db.tx(() => {
    loadMember(ctx, actor, i.memberId);
    if (i.membershipId && !ctx.db.get('SELECT 1 FROM memberships WHERE id = ? AND member_id = ?', i.membershipId, i.memberId)) throw notFound('Gói tập');
    id = insertPayment(ctx, actor, 'receipt', i);
  });
  ctx.notify('fees');
  return getPayment(ctx, id);
}

/** BR-27: chỉ hoàn khi hội viên đang dư, không vượt số dư. */
export function createRefund(ctx: AppContext, actor: Actor, i: z.infer<typeof RefundInput>): PaymentDto {
  requirePerm(actor, 'fee.refund');
  const dup = ctx.db.get<Row>('SELECT id FROM fee_payments WHERE client_key = ?', i.clientKey);
  if (dup) return getPayment(ctx, dup.id);
  let id = '';
  ctx.db.tx(() => {
    loadMember(ctx, actor, i.memberId);
    const credit = -totalsOf(ctx, i.memberId).balance;
    if (credit <= 0) throw conflict('NO_CREDIT', 'Hội viên không có tiền dư để hoàn');
    if (i.amount > credit) throw conflict('OVER_CREDIT', `Chỉ hoàn tối đa số tiền dư ${credit}`);
    id = insertPayment(ctx, actor, 'refund', { clientKey: i.clientKey, memberId: i.memberId, membershipId: null, amount: i.amount, method: i.method, note: i.reason });
  });
  ctx.notify('fees');
  return getPayment(ctx, id);
}

/** BR-26: phiếu không sửa; hủy cần lý do và chỉ khi ngày đó chưa kiểm két. */
export function voidPayment(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VoidInput>): PaymentDto {
  requirePerm(actor, 'fee.void');
  ctx.db.tx(() => {
    const p = ctx.db.get<Row>('SELECT * FROM fee_payments WHERE id = ?', id);
    if (!p) throw notFound('Phiếu');
    loadMember(ctx, actor, p.member_id);
    if (p.status !== 'done') throw conflict('ALREADY_VOID', 'Phiếu đã hủy');
    if (ctx.db.get('SELECT 1 FROM cash_counts WHERE day = ?', p.day)) throw conflict('DAY_CLOSED', `Ngày ${p.day} đã kiểm két, điều chỉnh bằng phiếu hoàn hoặc khoản điều chỉnh`);
    ctx.db.run("UPDATE fee_payments SET status='void', voided_by=?, voided_at=?, void_reason=? WHERE id=?", actor.userId, ctx.now(), i.reason, id);
    ctx.audit(actor, 'payment.void', 'fee_payment', id, { before: p, reason: i.reason });
  });
  ctx.notify('fees');
  return getPayment(ctx, id);
}
