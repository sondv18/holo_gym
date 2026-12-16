// SPDX-License-Identifier: GPL-3.0-or-later
// Danh mục: chi nhánh, phòng / khu tập, gói tập, nhân sự / huấn luyện viên (docs/02-dac-ta.md mục 2).
import type { z } from 'zod';
import type { BranchDto, BranchInput, PlanDto, PlanInput, RoomDto, RoomInput, StaffDto, StaffInput } from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { setSalary } from './payroll.ts';
import { assertBranch } from './scope.ts';

const b = (v: boolean) => (v ? 1 : 0);

// ---------- chi nhánh
const branchDto = (r: Row): BranchDto => ({ id: r.id, name: r.name, address: r.address, active: !!r.active });
export function listBranches(ctx: AppContext): BranchDto[] {
  return ctx.db.all<Row>('SELECT * FROM branches ORDER BY active DESC, created_at').map(branchDto);
}
export function saveBranch(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof BranchInput>): BranchDto {
  requirePerm(actor, 'catalog.manage');
  assertBranch(actor, id);
  const bid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      if (!ctx.db.run('UPDATE branches SET name=?, address=?, active=? WHERE id=?', i.name, i.address, b(i.active), id).changes) throw notFound('Chi nhánh');
    } else ctx.db.run('INSERT INTO branches(id, name, address, active, created_at) VALUES (?,?,?,?,?)', bid, i.name, i.address, b(i.active), ctx.now());
    ctx.audit(actor, id ? 'branch.update' : 'branch.create', 'branch', bid, i);
  });
  ctx.notify('catalog');
  return branchDto(ctx.db.get<Row>('SELECT * FROM branches WHERE id = ?', bid)!);
}

// ---------- phòng
const roomDto = (r: Row): RoomDto => ({ id: r.id, branchId: r.branch_id, branchName: r.branch_name ?? '', name: r.name, capacity: r.capacity, active: !!r.active });
export function listRooms(ctx: AppContext, actor: Actor): RoomDto[] {
  return ctx.db
    .all<Row>(
      `SELECT r.*, b.name AS branch_name FROM rooms r JOIN branches b ON b.id = r.branch_id
       WHERE (? IS NULL OR r.branch_id = ?) ORDER BY r.active DESC, b.created_at, r.name COLLATE NOCASE`,
      actor.branchId,
      actor.branchId,
    )
    .map(roomDto);
}
export function saveRoom(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof RoomInput>): RoomDto {
  requirePerm(actor, 'catalog.manage');
  assertBranch(actor, i.branchId);
  if (!ctx.db.get('SELECT 1 FROM branches WHERE id = ?', i.branchId)) throw notFound('Chi nhánh');
  const rid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM rooms WHERE id = ?', id);
      if (!cur) throw notFound('Phòng');
      assertBranch(actor, cur.branch_id);
      ctx.db.run('UPDATE rooms SET branch_id=?, name=?, capacity=?, active=? WHERE id=?', i.branchId, i.name, i.capacity, b(i.active), id);
    } else ctx.db.run('INSERT INTO rooms(id, branch_id, name, capacity, active, created_at) VALUES (?,?,?,?,?,?)', rid, i.branchId, i.name, i.capacity, b(i.active), ctx.now());
    ctx.audit(actor, id ? 'room.update' : 'room.create', 'room', rid, i);
  });
  ctx.notify('catalog');
  return roomDto(ctx.db.get<Row>('SELECT r.*, b.name AS branch_name FROM rooms r JOIN branches b ON b.id = r.branch_id WHERE r.id = ?', rid)!);
}

// ---------- gói tập (BR-01)
const PLAN_SQL = 'SELECT p.*, b.name AS branch_name FROM plans p LEFT JOIN branches b ON b.id = p.branch_id';
export const planDto = (r: Row): PlanDto => ({
  id: r.id,
  code: r.code,
  name: r.name,
  kind: r.kind,
  days: r.days,
  visits: r.visits,
  price: r.price,
  branchId: r.branch_id ?? null,
  branchName: r.branch_name ?? null,
  allowClasses: !!r.allow_classes,
  maxFreezeDays: r.max_freeze_days,
  description: r.description,
  active: !!r.active,
});
export function listPlans(ctx: AppContext): PlanDto[] {
  return ctx.db.all<Row>(`${PLAN_SQL} ORDER BY p.active DESC, p.kind, p.price`).map(planDto);
}
export function savePlan(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof PlanInput>): PlanDto {
  requirePerm(actor, 'catalog.manage');
  if (i.branchId && !ctx.db.get('SELECT 1 FROM branches WHERE id = ?', i.branchId)) throw notFound('Chi nhánh');
  const visits = i.kind === 'time' ? 0 : i.visits;
  const now = ctx.now();
  const pid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const before = ctx.db.get<Row>('SELECT * FROM plans WHERE id = ?', id);
      if (!before) throw notFound('Gói tập');
      ctx.db.run(
        'UPDATE plans SET code=?, name=?, kind=?, days=?, visits=?, price=?, branch_id=?, allow_classes=?, max_freeze_days=?, description=?, active=?, updated_at=? WHERE id=?',
        i.code,
        i.name,
        i.kind,
        i.days,
        visits,
        i.price,
        i.branchId,
        b(i.allowClasses),
        i.maxFreezeDays,
        i.description,
        b(i.active),
        now,
        id,
      );
      ctx.audit(actor, 'plan.update', 'plan', pid, { before, after: i });
    } else {
      ctx.db.run(
        'INSERT INTO plans(id, code, name, kind, days, visits, price, branch_id, allow_classes, max_freeze_days, description, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        pid,
        i.code,
        i.name,
        i.kind,
        i.days,
        visits,
        i.price,
        i.branchId,
        b(i.allowClasses),
        i.maxFreezeDays,
        i.description,
        b(i.active),
        now,
        now,
      );
      ctx.audit(actor, 'plan.create', 'plan', pid, i);
    }
  });
  ctx.notify('catalog');
  return planDto(ctx.db.get<Row>(`${PLAN_SQL} WHERE p.id = ?`, pid)!);
}

// ---------- nhân sự
export const staffDto = (r: Row): StaffDto => ({
  id: r.id,
  name: r.name,
  phone: r.phone,
  userId: r.user_id,
  isTrainer: !!r.is_trainer,
  ptRate: r.pt_rate,
  classRate: r.class_rate,
  salePercent: r.sale_percent,
  sort: r.sort,
  active: !!r.active,
});
/** Ai đăng nhập cũng xem được danh sách (để chọn HLV); đơn giá, hoa hồng chỉ chủ / quản lý thấy. */
export function listStaff(ctx: AppContext, actor: Actor): StaffDto[] {
  const full = ['owner', 'manager'].includes(actor.role);
  return ctx.db
    .all<Row>('SELECT * FROM staff ORDER BY active DESC, sort, name COLLATE NOCASE')
    .map(staffDto)
    .map((s) => (full ? s : { ...s, ptRate: 0, classRate: 0, salePercent: 0 }));
}
export function saveStaff(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof StaffInput>): StaffDto {
  requirePerm(actor, 'catalog.manage');
  if (i.userId) {
    if (!ctx.db.get('SELECT 1 FROM users WHERE id = ?', i.userId)) throw badRequest('Tài khoản không tồn tại');
    if (ctx.db.get('SELECT 1 FROM staff WHERE user_id = ? AND id <> ?', i.userId, id ?? '')) throw badRequest('Tài khoản này đã gắn với nhân sự khác');
  }
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', id);
      if (!cur) throw notFound('Nhân sự');
      ctx.db.run(
        'UPDATE staff SET name=?, phone=?, user_id=?, is_trainer=?, pt_rate=?, class_rate=?, sale_percent=?, sort=?, active=?, updated_at=? WHERE id=?',
        i.name,
        i.phone,
        i.userId,
        b(i.isTrainer),
        i.ptRate,
        i.classRate,
        i.salePercent,
        i.sort,
        b(i.active),
        now,
        id,
      );
      // Cho nghỉ việc: thôi tính lương cứng từ hôm nay
      if (!i.active && cur.active) setSalary(ctx, actor, id, shopDay(ctx), 0);
    } else
      ctx.db.run(
        'INSERT INTO staff(id, name, phone, user_id, is_trainer, pt_rate, class_rate, sale_percent, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        sid,
        i.name,
        i.phone,
        i.userId,
        b(i.isTrainer),
        i.ptRate,
        i.classRate,
        i.salePercent,
        i.sort,
        b(i.active),
        now,
        now,
      );
    ctx.audit(actor, id ? 'staff.update' : 'staff.create', 'staff', sid, i);
  });
  ctx.notify('catalog');
  return staffDto(ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', sid)!);
}
