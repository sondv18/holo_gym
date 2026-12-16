// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo theo khoảng ngày và xuất Excel: báo cáo, bảng tiền công, hội viên, công nợ (docs/02-dac-ta.md mục 12).
import ExcelJS from 'exceljs';
import { addDays, MEMBER_STATUS_LABELS, PAY_METHODS, PAY_METHOD_LABELS, translate, type Lang, type PayMethod, type ReportDto } from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { payroll } from './payroll.ts';
import { getShop } from './shop.ts';
import { listDebts } from './fees.ts';
import { listMembers } from './members.ts';

export function report(ctx: AppContext, actor: Actor, from: string, to: string): ReportDto {
  requirePerm(actor, 'report.view');
  const br = actor.branchId;
  const one = (sql: string, ...p: (string | number | null)[]) => ctx.db.get<Row>(sql, ...p)!;
  const all = (sql: string, ...p: (string | number | null)[]) => ctx.db.all<Row>(sql, ...p);
  const memIn = '(? IS NULL OR st.branch_id = ? OR st.branch_id IS NULL)';
  const msFrom = `FROM memberships e JOIN members st ON st.id = e.member_id`;
  const n = (sql: string, ...p: (string | number | null)[]) => one(sql, ...p).n as number;
  // Hội viên hoạt động: có gói còn hạn ở ngày cuối kỳ (không tính gói chưa kích hoạt)
  const activeMembers = n(`SELECT COUNT(DISTINCT e.member_id) AS n ${msFrom} WHERE e.status = 'active' AND e.start_day <= ? AND e.end_day >= ? AND ${memIn}`, to, to, br, br);
  const newMembers = n(
    `SELECT COUNT(*) AS n FROM (SELECT e.member_id, MIN(e.sale_day) AS d ${msFrom} WHERE e.origin = 'sale' AND ${memIn} GROUP BY e.member_id) WHERE d >= ? AND d <= ?`,
    br,
    br,
    from,
    to,
  );
  const sold = n(`SELECT COUNT(*) AS n ${msFrom} WHERE e.origin = 'sale' AND e.sale_day >= ? AND e.sale_day <= ? AND ${memIn}`, from, to, br, br);
  const upgrades = n(`SELECT COUNT(*) AS n ${msFrom} WHERE e.origin = 'upgrade' AND e.sale_day >= ? AND e.sale_day <= ? AND ${memIn}`, from, to, br, br);
  const transfers = n(`SELECT COUNT(*) AS n ${msFrom} WHERE e.origin = 'transfer' AND e.sale_day >= ? AND e.sale_day <= ? AND ${memIn}`, from, to, br, br);
  const freezes = n(
    `SELECT COUNT(*) AS n FROM membership_freezes f JOIN memberships e ON e.id = f.membership_id JOIN members st ON st.id = e.member_id WHERE f.from_day >= ? AND f.from_day <= ? AND ${memIn}`,
    from,
    to,
    br,
    br,
  );
  const ck = one(
    `SELECT COUNT(*) AS total, COALESCE(SUM(c.counted),0) AS counted, COUNT(DISTINCT c.member_id) AS members FROM checkins c WHERE c.status = 'ok' AND c.day >= ? AND c.day <= ? AND (? IS NULL OR c.branch_id = ?)`,
    from,
    to,
    br,
    br,
  );
  // Tỷ lệ gia hạn: gói (hội viên) hết hạn trong kỳ; đã gia hạn = có gói mua mới (bán / nâng) bắt đầu từ 30 ngày trước hạn trở đi
  const ended = all(
    `SELECT e.member_id, MIN(e.end_day) AS d ${msFrom} WHERE e.status IN ('active','upgraded') AND e.origin <> 'transfer' AND e.end_day >= ? AND e.end_day <= ? AND ${memIn}
     AND e.to_membership_id IS NULL GROUP BY e.member_id`,
    from,
    to,
    br,
    br,
  );
  let renewed = 0;
  for (const r of ended)
    if (ctx.db.get("SELECT 1 FROM memberships WHERE member_id = ? AND origin IN ('sale','upgrade') AND status <> 'cancelled' AND end_day > ? AND start_day >= ?", r.member_id, r.d, addDays(r.d, -30))) renewed++;
  const renewal = { ended: ended.length, renewed, rate: ended.length ? Math.round((renewed * 1000) / ended.length) / 10 : 0 };
  // Doanh thu gói
  const chg = `FROM fee_charges f JOIN members st ON st.id = f.member_id WHERE f.status = 'open' AND f.day >= ? AND f.day <= ? AND ${memIn}`;
  const tot = one(`SELECT COALESCE(SUM(f.net),0) AS net, COALESCE(SUM(f.discount),0) AS discount ${chg}`, from, to, br, br);
  const byPlan = all(
    `SELECT e.plan_id, e.plan_name, COUNT(DISTINCT e.id) AS n, SUM(f.net) AS s FROM fee_charges f JOIN memberships e ON e.id = f.membership_id JOIN members st ON st.id = f.member_id
     WHERE f.status = 'open' AND f.kind IN ('plan','upgrade','credit') AND f.day >= ? AND f.day <= ? AND ${memIn} GROUP BY e.plan_id ORDER BY s DESC`,
    from,
    to,
    br,
    br,
  ).map((r) => ({ planId: r.plan_id as string, name: r.plan_name as string, sold: r.n as number, charged: r.s as number }));
  const pay = `FROM fee_payments p JOIN members st ON st.id = p.member_id WHERE p.status = 'done' AND p.day >= ? AND p.day <= ? AND ${memIn}`;
  const byMethod = Object.fromEntries(PAY_METHODS.map((m) => [m, 0])) as Record<PayMethod, number>;
  let collected = 0;
  let refunded = 0;
  for (const r of all(`SELECT p.kind, p.method, SUM(p.amount) AS s ${pay} GROUP BY p.kind, p.method`, from, to, br, br)) {
    byMethod[r.method as PayMethod] += r.kind === 'receipt' ? r.s : -r.s;
    if (r.kind === 'receipt') collected += r.s;
    else refunded += r.s;
  }
  // Bán kèm
  const saleW = `FROM retail_sales r WHERE r.status = 'done' AND r.day >= ? AND r.day <= ? AND (? IS NULL OR r.branch_id = ? OR r.branch_id IS NULL)`;
  const saleBy = Object.fromEntries(PAY_METHODS.map((m) => [m, 0])) as Record<PayMethod, number>;
  let saleCount = 0;
  let saleTotal = 0;
  for (const r of all(`SELECT r.method, COUNT(*) AS n, SUM(r.total) AS s ${saleW} GROUP BY r.method`, from, to, br, br)) {
    saleBy[r.method as PayMethod] = r.s;
    saleCount += r.n;
    saleTotal += r.s;
  }
  const top = all(`SELECT i.name, SUM(i.qty) AS q, SUM(i.amount) AS a FROM retail_items i WHERE i.sale_id IN (SELECT r.id ${saleW}) GROUP BY i.name ORDER BY a DESC LIMIT 10`, from, to, br, br).map(
    (r) => ({ name: r.name as string, qty: r.q as number, amount: r.a as number }),
  );
  const days = new Map<string, { day: string; collected: number; refunded: number; sales: number; checkins: number }>();
  const dayRow = (d: string) => days.get(d) ?? days.set(d, { day: d, collected: 0, refunded: 0, sales: 0, checkins: 0 }).get(d)!;
  for (const r of all(`SELECT p.day, SUM(CASE WHEN p.kind = 'receipt' THEN p.amount ELSE 0 END) AS c, SUM(CASE WHEN p.kind = 'refund' THEN p.amount ELSE 0 END) AS r ${pay} GROUP BY p.day`, from, to, br, br)) {
    dayRow(r.day).collected = r.c;
    dayRow(r.day).refunded = r.r;
  }
  for (const r of all(`SELECT r.day, SUM(r.total) AS s ${saleW} GROUP BY r.day`, from, to, br, br)) dayRow(r.day).sales = r.s;
  for (const r of all("SELECT day, COUNT(*) AS n FROM checkins WHERE status = 'ok' AND day >= ? AND day <= ? AND (? IS NULL OR branch_id = ?) GROUP BY day", from, to, br, br)) dayRow(r.day).checkins = r.n;
  const debts = listDebts(ctx, { ...actor, role: 'owner' }, {}).filter((d) => d.balance > 0);
  // Công suất lớp trong kỳ
  const classes = all(
    `SELECT c.id, c.code, c.name, c.capacity,
       (SELECT COUNT(*) FROM class_sessions x WHERE x.class_id = c.id AND x.status <> 'cancelled' AND x.day >= ? AND x.day <= ?) AS sessions,
       (SELECT COUNT(*) FROM class_bookings b JOIN class_sessions x ON x.id = b.session_id WHERE x.class_id = c.id AND b.status <> 'cancelled' AND x.status <> 'cancelled' AND x.day >= ? AND x.day <= ?) AS booked,
       (SELECT COUNT(*) FROM class_bookings b JOIN class_sessions x ON x.id = b.session_id WHERE x.class_id = c.id AND b.status = 'attended' AND x.day >= ? AND x.day <= ?) AS attended,
       (SELECT COUNT(*) FROM class_bookings b JOIN class_sessions x ON x.id = b.session_id WHERE x.class_id = c.id AND b.status = 'no_show' AND x.day >= ? AND x.day <= ?) AS no_show
     FROM classes c WHERE c.status <> 'cancelled' AND (? IS NULL OR c.branch_id = ?) ORDER BY c.code`,
    from,
    to,
    from,
    to,
    from,
    to,
    from,
    to,
    br,
    br,
  )
    .filter((r) => r.sessions)
    .map((r) => ({
      classId: r.id as string,
      code: r.code as string,
      name: r.name as string,
      sessions: r.sessions as number,
      capacity: r.capacity as number,
      booked: r.booked as number,
      attended: r.attended as number,
      noShow: r.no_show as number,
      fillRate: Math.round(((r.booked as number) * 1000) / ((r.capacity as number) * (r.sessions as number))) / 10,
    }));
  const trainers = payroll(ctx, actor, from, to)
    .rows.filter((r) => r.classSessions || r.ptSessions || r.commission)
    .map((r) => ({ staffId: r.staffId, name: r.name, classSessions: r.classSessions, ptSessions: r.ptSessions, classPay: r.classPay, ptPay: r.ptPay, commission: r.commission }))
    .sort((a, b) => b.ptSessions + b.classSessions - (a.ptSessions + a.classSessions));
  const cash = all('SELECT kind, category, SUM(amount) AS amount FROM cash_entries WHERE deleted_at IS NULL AND day >= ? AND day <= ? GROUP BY kind, category ORDER BY kind, amount DESC', from, to).map(
    (r) => ({ kind: r.kind as 'in' | 'out', category: r.category as string, amount: r.amount as number }),
  );
  return {
    from,
    to,
    activeMembers,
    newMembers,
    sold,
    upgrades,
    transfers,
    freezes,
    checkins: { total: ck.total as number, counted: ck.counted as number, members: ck.members as number },
    renewal,
    byPlan,
    charged: tot.net,
    discount: tot.discount,
    collected,
    refunded,
    byMethod,
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    sales: { count: saleCount, total: saleTotal, byMethod: saleBy, top },
    debtTotal: debts.reduce((a, d) => a + d.balance, 0),
    debtMembers: debts.length,
    classes,
    trainers,
    cash,
    cashIn: cash.filter((c) => c.kind === 'in').reduce((a, c) => a + c.amount, 0),
    cashOut: cash.filter((c) => c.kind === 'out').reduce((a, c) => a + c.amount, 0),
  };
}

// ---------- Excel
const MONEY = '#,##0';

function sheet(wb: ExcelJS.Workbook, name: string, title: string, head: string[], rows: (string | number)[][], moneyCols: number[]) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.addRow([title]).font = { bold: true, size: 13 };
  ws.addRow([]);
  const h = ws.addRow(head);
  h.font = { bold: true };
  h.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  });
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => {
    c.width = i === 0 ? 24 : 15;
    if (moneyCols.includes(i)) c.numFmt = MONEY;
  });
  return ws;
}

export async function reportXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const r = report(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const range = `${getShop(ctx).name} · ${from} → ${to}`;
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Tổng quan'),
    `${tr('Báo cáo')} ${range}`,
    [tr('Chỉ tiêu'), tr('Giá trị')],
    [
      [tr('Hội viên hoạt động'), r.activeMembers],
      [tr('Hội viên mới'), r.newMembers],
      [tr('Gói bán mới'), r.sold],
      [tr('Nâng gói'), r.upgrades],
      [tr('Chuyển nhượng'), r.transfers],
      [tr('Bảo lưu'), r.freezes],
      [tr('Lượt check-in'), r.checkins.total],
      [tr('Tỷ lệ gia hạn (%)'), r.renewal.rate],
      [tr('Phải thu thuần'), r.charged],
      [tr('Giảm giá'), r.discount],
      [tr('Đã thu'), r.collected],
      [tr('Đã hoàn'), r.refunded],
      ...PAY_METHODS.map((m) => [tr(PAY_METHOD_LABELS[m]), r.byMethod[m]] as [string, number]),
      [tr('Bán kèm'), r.sales.total],
      [tr('Công nợ hiện tại'), r.debtTotal],
      [tr('Thu khác'), r.cashIn],
      [tr('Chi'), r.cashOut],
    ],
    [1],
  );
  sheet(wb, tr('Theo gói'), range, [tr('Gói tập'), tr('Số gói'), tr('Phải thu thuần')], r.byPlan.map((c) => [c.name, c.sold, c.charged]), [2]);
  sheet(
    wb,
    tr('Lớp nhóm'),
    range,
    [tr('Mã lớp'), tr('Tên lớp'), tr('Số buổi'), tr('Sức chứa'), tr('Chỗ đã đặt'), tr('Có mặt'), tr('Vắng không báo'), tr('Công suất (%)')],
    r.classes.map((c) => [c.code, c.name, c.sessions, c.capacity, c.booked, c.attended, c.noShow, c.fillRate]),
    [],
  );
  sheet(
    wb,
    tr('Huấn luyện viên'),
    range,
    [tr('Huấn luyện viên'), tr('Buổi lớp'), tr('Buổi PT'), tr('Tiền lớp'), tr('Tiền PT'), tr('Hoa hồng')],
    r.trainers.map((t) => [t.name, t.classSessions, t.ptSessions, t.classPay, t.ptPay, t.commission]),
    [3, 4, 5],
  );
  sheet(wb, tr('Theo ngày'), range, [tr('Ngày'), tr('Đã thu'), tr('Đã hoàn'), tr('Bán kèm'), tr('Check-in')], r.byDay.map((d) => [d.day, d.collected, d.refunded, d.sales, d.checkins]), [1, 2, 3]);
  sheet(wb, tr('Bán kèm'), range, [tr('Hàng hóa'), tr('Số lượng'), tr('Thành tiền')], r.sales.top.map((x) => [x.name, x.qty, x.amount]), [2]);
  sheet(wb, tr('Thu chi'), range, [tr('Nhóm'), tr('Loại'), tr('Số tiền')], r.cash.map((c) => [c.category, tr(c.kind === 'in' ? 'Thu' : 'Chi'), c.amount]), [2]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function payrollXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const p = payroll(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  const head = [tr('Nhân sự'), tr('Buổi lớp'), tr('Tiền lớp'), tr('Buổi PT'), tr('Tiền PT'), tr('Doanh số gói'), tr('Hoa hồng'), tr('Thưởng'), tr('Lương cứng'), tr('Phạt'), tr('Tạm ứng'), tr('Còn nhận')];
  const line = (n: string, r: Omit<(typeof p.rows)[number], 'staffId' | 'name'>) => [n, r.classSessions, r.classPay, r.ptSessions, r.ptPay, r.saleAmount, r.commission, r.bonus, r.salary, r.penalty, r.advance, r.net];
  const ws = sheet(wb, tr('Tiền công'), `${tr('Bảng tiền công')} ${getShop(ctx).name} · ${from} → ${to}`, head, [...p.rows.map((r) => line(r.name, r)), line(tr('Tổng'), p.total)], [2, 4, 5, 6, 7, 8, 9, 10, 11]);
  ws.lastRow!.font = { bold: true };
  sheet(
    wb,
    tr('Khoản điều chỉnh'),
    `${from} → ${to}`,
    [tr('Ngày'), tr('Nhân sự'), tr('Loại'), tr('Số tiền'), tr('Ghi chú')],
    p.items.map((i) => [i.day, i.staffName, tr({ bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' }[i.kind]), i.amount, i.note]),
    [3],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function membersXlsx(ctx: AppContext, actor: Actor, lang: Lang): Promise<Buffer> {
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  const list = listMembers(ctx, actor, { all: true });
  sheet(
    wb,
    tr('Hội viên'),
    `${tr('Danh sách hội viên')} ${getShop(ctx).name}`,
    [tr('Mã'), tr('Mã thẻ'), tr('Họ tên'), tr('Ngày sinh'), tr('SĐT'), tr('Email'), tr('Trạng thái'), tr('Gói đang dùng'), tr('Hạn đến'), tr('Công nợ')],
    list.map((s) => [s.code, s.cardCode, s.name, s.birthDay, s.phone, s.email, tr(MEMBER_STATUS_LABELS[s.status]), s.activePlans.join(', '), s.validUntil ?? '', s.balance]),
    [9],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function debtsXlsx(ctx: AppContext, actor: Actor, lang: Lang): Promise<Buffer> {
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Công nợ'),
    `${tr('Công nợ hội viên')} ${getShop(ctx).name}`,
    [tr('Mã'), tr('Họ tên'), tr('SĐT'), tr('Phải thu'), tr('Đã thu'), tr('Đã hoàn'), tr('Còn nợ')],
    listDebts(ctx, actor, {}).map((d) => [d.code, d.name, d.phone, d.charged, d.paid, d.refunded, d.balance]),
    [3, 4, 5, 6],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
