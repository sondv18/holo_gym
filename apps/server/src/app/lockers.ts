// SPDX-License-Identifier: GPL-3.0-or-later
// Cho thuê tủ đồ (docs/02-dac-ta.md mục 9: BR-31): một tủ một lượt thuê; tiền thuê + cọc vào công nợ; trả tủ ghi có cọc.
import type { z } from 'zod';
import type { LockerDto, LockerInput, LockerRentalDto, RentInput, ReturnInput } from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { assertBranch } from './scope.ts';
import { addCharge, loadMember } from './fees.ts';

const RENT_SQL = `SELECT x.*, l.code AS locker_code, m.name AS member_name, m.code AS member_code FROM locker_rentals x
  JOIN lockers l ON l.id = x.locker_id JOIN members m ON m.id = x.member_id`;
const rentalDto = (r: Row): LockerRentalDto => ({
  id: r.id,
  lockerId: r.locker_id,
  lockerCode: r.locker_code,
  memberId: r.member_id,
  memberName: r.member_name,
  memberCode: r.member_code,
  from: r.from_day,
  until: r.until_day,
  fee: r.fee,
  deposit: r.deposit,
  status: r.status,
  depositKept: !!r.deposit_kept,
  returnedAt: r.returned_at ?? null,
});
export const rentalsOf = (ctx: AppContext, memberId: string): LockerRentalDto[] => ctx.db.all<Row>(`${RENT_SQL} WHERE x.member_id = ? ORDER BY x.created_at DESC`, memberId).map(rentalDto);

export function listLockers(ctx: AppContext, actor: Actor): LockerDto[] {
  requirePerm(actor, 'member.view');
  return ctx.db
    .all<Row>('SELECT l.*, b.name AS branch_name FROM lockers l JOIN branches b ON b.id = l.branch_id WHERE (? IS NULL OR l.branch_id = ?) ORDER BY b.created_at, length(l.code), l.code', actor.branchId, actor.branchId)
    .map((r) => {
      const rent = ctx.db.get<Row>(`${RENT_SQL} WHERE x.locker_id = ? AND x.status = 'active'`, r.id);
      return { id: r.id, branchId: r.branch_id, branchName: r.branch_name, code: r.code, active: !!r.active, note: r.note, rental: rent ? rentalDto(rent) : null };
    });
}

export function saveLocker(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof LockerInput>): void {
  requirePerm(actor, 'catalog.manage');
  assertBranch(actor, i.branchId);
  if (!ctx.db.get('SELECT 1 FROM branches WHERE id = ?', i.branchId)) throw notFound('Chi nhánh');
  const lid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM lockers WHERE branch_id = ? AND code = ? AND id <> ?', i.branchId, i.code, lid)) throw conflict('CODE_TAKEN', 'Số tủ đã có ở chi nhánh này');
    if (id) {
      if (!ctx.db.run('UPDATE lockers SET branch_id=?, code=?, active=?, note=? WHERE id=?', i.branchId, i.code, i.active ? 1 : 0, i.note, id).changes) throw notFound('Tủ đồ');
    } else ctx.db.run('INSERT INTO lockers(id, branch_id, code, active, note, created_at) VALUES (?,?,?,?,?,?)', lid, i.branchId, i.code, i.active ? 1 : 0, i.note, ctx.now());
    ctx.audit(actor, id ? 'locker.update' : 'locker.create', 'locker', lid, i);
  });
  ctx.notify('catalog');
}

/** BR-31: thuê tủ: tủ đang có người thuê → chặn; lập phải thu tiền thuê và tiền cọc. */
export function rent(ctx: AppContext, actor: Actor, i: z.infer<typeof RentInput>): LockerRentalDto {
  requirePerm(actor, 'locker.manage');
  const dup = ctx.db.get<Row>('SELECT id FROM locker_rentals WHERE client_key = ?', i.clientKey);
  if (dup) return rentalDto(ctx.db.get<Row>(`${RENT_SQL} WHERE x.id = ?`, dup.id)!);
  let id = '';
  ctx.db.tx(() => {
    const l = ctx.db.get<Row>('SELECT * FROM lockers WHERE id = ?', i.lockerId);
    if (!l || !l.active) throw notFound('Tủ đồ');
    assertBranch(actor, l.branch_id);
    loadMember(ctx, actor, i.memberId);
    if (ctx.db.get("SELECT 1 FROM locker_rentals WHERE locker_id = ? AND status = 'active'", l.id)) throw conflict('LOCKER_BUSY', `Tủ ${l.code} đang có người thuê`);
    id = uuidv7();
    ctx.db.run(
      "INSERT INTO locker_rentals(id, locker_id, member_id, from_day, until_day, fee, deposit, status, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,'active',?,?,?)",
      id,
      l.id,
      i.memberId,
      i.from,
      i.until,
      i.fee,
      i.deposit,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    const day = shopDay(ctx);
    const base = { memberId: i.memberId, membershipId: null, discount: 0, discountReason: '', day, refType: 'locker_rental', refId: id };
    if (i.fee > 0) addCharge(ctx, actor, { ...base, kind: 'locker', amount: i.fee, note: `Tủ ${l.code} ${i.from} → ${i.until}` });
    if (i.deposit > 0) addCharge(ctx, actor, { ...base, kind: 'deposit', amount: i.deposit, note: `Cọc tủ ${l.code}` });
    ctx.audit(actor, 'locker.rent', 'locker_rental', id, i);
  });
  ctx.notify('catalog', 'fees', 'members');
  return rentalDto(ctx.db.get<Row>(`${RENT_SQL} WHERE x.id = ?`, id)!);
}

/** BR-31: trả tủ: ghi có tiền cọc (thành tiền dư để hoàn); giữ cọc (mất chìa, hư hỏng) cần lý do. */
export function returnLocker(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ReturnInput>): LockerRentalDto {
  requirePerm(actor, 'locker.manage');
  ctx.db.tx(() => {
    const r = ctx.db.get<Row>(`${RENT_SQL} WHERE x.id = ?`, id);
    if (!r) throw notFound('Lượt thuê tủ');
    if (r.status !== 'active') throw conflict('ALREADY_RETURNED', 'Tủ đã trả');
    if (i.keepDeposit && !i.reason.trim()) throw badRequest('Giữ cọc cần nhập lý do');
    const now = ctx.now();
    ctx.db.run("UPDATE locker_rentals SET status='returned', deposit_kept=?, return_reason=?, returned_by=?, returned_at=? WHERE id=?", i.keepDeposit ? 1 : 0, i.reason || null, actor.userId, now, id);
    if (r.deposit > 0 && !i.keepDeposit)
      addCharge(ctx, actor, {
        memberId: r.member_id,
        membershipId: null,
        kind: 'credit',
        amount: -r.deposit,
        discount: 0,
        discountReason: '',
        note: `Trả cọc tủ ${r.locker_code}`,
        day: shopDay(ctx),
        refType: 'locker_return',
        refId: id,
      });
    ctx.audit(actor, 'locker.return', 'locker_rental', id, { keepDeposit: i.keepDeposit, reason: i.reason });
  });
  ctx.notify('catalog', 'fees', 'members');
  return rentalDto(ctx.db.get<Row>(`${RENT_SQL} WHERE x.id = ?`, id)!);
}
