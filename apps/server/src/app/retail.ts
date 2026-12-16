// SPDX-License-Identifier: GPL-3.0-or-later
// Bán kèm nước, thực phẩm bổ sung, phụ kiện (docs/02-dac-ta.md mục 9: BR-29..30): tồn kho, phiếu bán trả ngay, hủy phiếu trả tồn.
import type { z } from 'zod';
import type { ProductDto, ProductInput, SaleDto, SaleInput, StockInput, VoidInput } from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { compactDay, nextCode } from '../core/codes.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { assertBranch } from './scope.ts';
import { assertDiscountAllowed } from './fees.ts';

const productDto = (r: Row): ProductDto => ({ id: r.id, sku: r.sku, name: r.name, category: r.category, unit: r.unit, price: r.price, stock: r.stock, active: !!r.active });

export function listProducts(ctx: AppContext): ProductDto[] {
  return ctx.db.all<Row>('SELECT * FROM products ORDER BY active DESC, category, name COLLATE NOCASE').map(productDto);
}

export function saveProduct(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof ProductInput>): ProductDto {
  requirePerm(actor, 'stock.manage');
  const pid = id ?? uuidv7();
  const now = ctx.now();
  ctx.db.tx(() => {
    if (id) {
      const before = ctx.db.get<Row>('SELECT * FROM products WHERE id = ?', id);
      if (!before) throw notFound('Hàng hóa');
      ctx.db.run('UPDATE products SET sku=?, name=?, category=?, unit=?, price=?, active=?, updated_at=? WHERE id=?', i.sku, i.name, i.category, i.unit, i.price, i.active ? 1 : 0, now, id);
      ctx.audit(actor, 'product.update', 'product', id, { before, after: i });
    } else {
      ctx.db.run('INSERT INTO products(id, sku, name, category, unit, price, stock, active, created_at, updated_at) VALUES (?,?,?,?,?,?,0,?,?,?)', pid, i.sku, i.name, i.category, i.unit, i.price, i.active ? 1 : 0, now, now);
      ctx.audit(actor, 'product.create', 'product', pid, i);
    }
  });
  ctx.notify('shop');
  return productDto(ctx.db.get<Row>('SELECT * FROM products WHERE id = ?', pid)!);
}

/** BR-30: nhập hàng (số dương) / điều chỉnh giảm (số âm, bắt buộc lý do); tồn không âm. */
export function moveStock(ctx: AppContext, actor: Actor, i: z.infer<typeof StockInput>): ProductDto {
  requirePerm(actor, 'stock.manage');
  ctx.db.tx(() => {
    const p = ctx.db.get<Row>('SELECT * FROM products WHERE id = ?', i.productId);
    if (!p) throw notFound('Hàng hóa');
    if (i.qty < 0 && !i.note.trim()) throw badRequest('Điều chỉnh giảm tồn cần nhập lý do');
    if (p.stock + i.qty < 0) throw conflict('OUT_OF_STOCK', `Tồn hiện có ${p.stock}, không giảm quá số này`);
    ctx.db.run('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?', i.qty, ctx.now(), p.id);
    ctx.db.run('INSERT INTO stock_moves(id, product_id, qty, kind, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)', uuidv7(), p.id, i.qty, i.qty > 0 ? 'in' : 'adjust', i.note, actor.userId, ctx.now());
    ctx.audit(actor, 'stock.move', 'product', p.id, { qty: i.qty, before: p.stock, note: i.note });
  });
  ctx.notify('shop');
  return productDto(ctx.db.get<Row>('SELECT * FROM products WHERE id = ?', i.productId)!);
}

const SALE_SQL = 'SELECT r.*, m.name AS member_name, u.full_name AS user_name FROM retail_sales r LEFT JOIN members m ON m.id = r.member_id LEFT JOIN users u ON u.id = r.created_by';
function saleDto(ctx: AppContext, r: Row): SaleDto {
  return {
    id: r.id,
    code: r.code,
    memberId: r.member_id ?? null,
    memberName: r.member_name ?? null,
    day: r.day,
    method: r.method,
    subtotal: r.subtotal,
    discount: r.discount,
    total: r.total,
    items: ctx.db.all<Row>('SELECT * FROM retail_items WHERE sale_id = ?', r.id).map((x) => ({ productId: x.product_id, name: x.name, qty: x.qty, price: x.price, amount: x.amount })),
    status: r.status,
    voidReason: r.void_reason ?? null,
    createdBy: r.user_name ?? null,
    createdAt: r.created_at,
  };
}
const getSale = (ctx: AppContext, id: string) => saleDto(ctx, ctx.db.get<Row>(`${SALE_SQL} WHERE r.id = ?`, id)!);
export const salesOf = (ctx: AppContext, memberId: string): SaleDto[] => ctx.db.all<Row>(`${SALE_SQL} WHERE r.member_id = ? ORDER BY r.created_at DESC LIMIT 100`, memberId).map((r) => saleDto(ctx, r));

export function listSales(ctx: AppContext, actor: Actor, from: string, to: string): SaleDto[] {
  requirePerm(actor, 'shop.sell');
  return ctx.db
    .all<Row>(`${SALE_SQL} WHERE r.day >= ? AND r.day <= ? AND (? IS NULL OR r.branch_id = ? OR r.branch_id IS NULL) ORDER BY r.created_at DESC LIMIT 2000`, from, to, actor.branchId, actor.branchId)
    .map((r) => saleDto(ctx, r));
}

/** BR-29: phiếu bán trả ngay; thiếu tồn → chặn; giảm giá theo BR-04; cùng client_key không bán hai lần. */
export function createSale(ctx: AppContext, actor: Actor, i: z.infer<typeof SaleInput>): SaleDto {
  requirePerm(actor, 'shop.sell');
  const dup = ctx.db.get<Row>('SELECT id FROM retail_sales WHERE client_key = ?', i.clientKey);
  if (dup) return getSale(ctx, dup.id);
  let id = '';
  ctx.db.tx(() => {
    if (i.memberId) {
      const m = ctx.db.get<Row>('SELECT branch_id FROM members WHERE id = ?', i.memberId);
      if (!m) throw notFound('Hội viên');
      assertBranch(actor, m.branch_id);
    }
    const branch = actor.branchId ?? i.branchId;
    const qty = new Map<string, number>();
    for (const it of i.items) qty.set(it.productId, (qty.get(it.productId) ?? 0) + it.qty);
    const lines: { p: Row; qty: number }[] = [];
    for (const [pid, q] of qty) {
      const p = ctx.db.get<Row>('SELECT * FROM products WHERE id = ?', pid);
      if (!p || !p.active) throw notFound('Hàng hóa');
      if (p.stock < q) throw conflict('OUT_OF_STOCK', `${p.name} chỉ còn ${p.stock}`);
      lines.push({ p, qty: q });
    }
    const subtotal = lines.reduce((a, l) => a + l.p.price * l.qty, 0);
    assertDiscountAllowed(ctx, actor, subtotal, i.discount, i.discountReason);
    const day = shopDay(ctx);
    id = uuidv7();
    const now = ctx.now();
    const code = nextCode(ctx.db, 'retail_sales', `BH${compactDay(day)}`, 3);
    ctx.db.run(
      `INSERT INTO retail_sales(id, code, member_id, branch_id, day, method, subtotal, discount, discount_reason, total, note, client_key, status, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'done',?,?)`,
      id,
      code,
      i.memberId,
      branch,
      day,
      i.method,
      subtotal,
      i.discount,
      i.discountReason,
      subtotal - i.discount,
      i.note,
      i.clientKey,
      actor.userId,
      now,
    );
    for (const l of lines) {
      ctx.db.run('INSERT INTO retail_items(id, sale_id, product_id, name, qty, price, amount) VALUES (?,?,?,?,?,?,?)', uuidv7(), id, l.p.id, l.p.name, l.qty, l.p.price, l.p.price * l.qty);
      ctx.db.run('UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ?', l.qty, now, l.p.id);
      ctx.db.run("INSERT INTO stock_moves(id, product_id, qty, kind, ref_id, created_by, created_at) VALUES (?,?,?,'sale',?,?,?)", uuidv7(), l.p.id, -l.qty, id, actor.userId, now);
    }
    ctx.audit(actor, 'sale.create', 'retail_sale', id, { code, total: subtotal - i.discount, discount: i.discount, reason: i.discountReason });
  });
  ctx.notify('shop', 'fees');
  return getSale(ctx, id);
}

/** BR-29: hủy phiếu bán: lý do, quyền hủy phiếu, ngày chưa kiểm két; trả lại tồn. */
export function voidSale(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VoidInput>): SaleDto {
  requirePerm(actor, 'fee.void');
  ctx.db.tx(() => {
    const s = ctx.db.get<Row>('SELECT * FROM retail_sales WHERE id = ?', id);
    if (!s) throw notFound('Phiếu bán');
    assertBranch(actor, s.branch_id);
    if (s.status !== 'done') throw conflict('ALREADY_VOID', 'Phiếu đã hủy');
    if (ctx.db.get('SELECT 1 FROM cash_counts WHERE day = ?', s.day)) throw conflict('DAY_CLOSED', `Ngày ${s.day} đã kiểm két`);
    const now = ctx.now();
    ctx.db.run("UPDATE retail_sales SET status='void', voided_by=?, voided_at=?, void_reason=? WHERE id=?", actor.userId, now, i.reason, id);
    for (const it of ctx.db.all<Row>('SELECT * FROM retail_items WHERE sale_id = ?', id)) {
      ctx.db.run('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?', it.qty, now, it.product_id);
      ctx.db.run("INSERT INTO stock_moves(id, product_id, qty, kind, ref_id, note, created_by, created_at) VALUES (?,?,?,'void',?,?,?,?)", uuidv7(), it.product_id, it.qty, id, i.reason, actor.userId, now);
    }
    ctx.audit(actor, 'sale.void', 'retail_sale', id, { before: s, reason: i.reason });
  });
  ctx.notify('shop', 'fees');
  return getSale(ctx, id);
}
