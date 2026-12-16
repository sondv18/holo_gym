// SPDX-License-Identifier: GPL-3.0-or-later
// Thu chi, kiểm két, tiền công, báo cáo (docs/02-dac-ta.md mục 8, 10, 11). Tiền là số nguyên đồng.
import { z } from 'zod';
import { type PayMethod, PAY_METHODS } from './gym.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');

// ---------- thu chi
export const CASH_KINDS = ['in', 'out'] as const;
export type CashKind = (typeof CASH_KINDS)[number];
/** Nhóm gợi ý; người dùng gõ nhóm khác được. */
export const CASH_CATEGORIES: Record<CashKind, string[]> = {
  in: ['Thu khác'],
  out: ['Mặt bằng', 'Điện nước', 'Thiết bị, bảo trì', 'Lương', 'Tạm ứng', 'Marketing', 'Nộp ngân hàng', 'Chi khác'],
};
export const CashEntryInput = z.object({
  kind: z.enum(CASH_KINDS),
  category: str(60).min(1, 'Chọn nhóm thu chi'),
  amount: money.min(1, 'Nhập số tiền'),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
  day: day.optional(),
});
export interface CashEntryDto {
  id: string;
  day: string;
  kind: CashKind;
  category: string;
  amount: number;
  method: PayMethod;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export const CashCountInput = z.object({ day, counted: money, note: str(300).default('') });
export interface CashBookDto {
  day: string;
  /** Tồn đầu ngày = số kiểm két gần nhất trước ngày này (0 nếu chưa kiểm lần nào). */
  opening: number;
  openingFrom: string | null;
  /** Thu tiền gói, tủ… tiền mặt − hoàn tiền mặt trong ngày. */
  feeCash: number;
  /** Bán kèm tiền mặt trong ngày. */
  saleCash: number;
  saleTransfer: number;
  saleCard: number;
  cashIn: number;
  cashOut: number;
  expected: number;
  count: { counted: number; expected: number; diff: number; note: string; by: string | null; at: number } | null;
  entries: CashEntryDto[];
  /** Ngoài tiền mặt: chuyển khoản, thẻ trong ngày (để đối chiếu sao kê). */
  feeTransfer: number;
  feeCard: number;
  /** Phiếu thu, phiếu hoàn trong ngày. */
  payments: { code: string; kind: 'receipt' | 'refund' | 'sale'; memberName: string; method: PayMethod; amount: number; status: 'done' | 'void' }[];
}

// ---------- tiền công
export const PAYROLL_KINDS = ['bonus', 'penalty', 'advance', 'salary'] as const;
export type PayrollKind = (typeof PAYROLL_KINDS)[number];
export const PAYROLL_KIND_LABELS: Record<PayrollKind, string> = { bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' };
/** Lương cứng mỗi tháng của nhân sự, áp dụng từ ngày `from`. Bảng tiền công chia theo số ngày của kỳ trong tháng. */
export const StaffSalaryInput = z.object({ amount: money, from: day });
export interface StaffSalaryDto {
  /** Mức đang áp dụng hôm nay (0 = không có lương cứng). */
  amount: number;
  history: { from: string; amount: number; by: string | null }[];
}

export const PayrollItemInput = z.object({
  staffId: z.string().min(1).max(64),
  day,
  kind: z.enum(PAYROLL_KINDS),
  amount: money.min(1, 'Nhập số tiền'),
  note: str(300).default(''),
});
export interface PayrollItemDto {
  id: string;
  staffId: string;
  staffName: string;
  day: string;
  kind: PayrollKind;
  amount: number;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export interface PayrollRowDto {
  staffId: string;
  name: string;
  /** BR-19: buổi lớp nhóm đã dạy và tiền chốt theo buổi. */
  classSessions: number;
  classPay: number;
  /** BR-22: buổi PT đã tập và tiền PT chốt theo buổi. */
  ptSessions: number;
  ptPay: number;
  /** BR-05: hoa hồng doanh số gói bán được trong kỳ. */
  saleAmount: number;
  commission: number;
  bonus: number;
  penalty: number;
  advance: number;
  salary: number;
  /** Còn nhận = tiền lớp + tiền PT + hoa hồng + thưởng + lương cứng − phạt − tạm ứng. */
  net: number;
}
export interface PayrollDto {
  from: string;
  to: string;
  rows: PayrollRowDto[];
  total: Omit<PayrollRowDto, 'staffId' | 'name'>;
  items: PayrollItemDto[];
  /** Kỳ đã chốt giao với khoảng đang xem. */
  closed: PayrollPeriodDto[];
}
export const PeriodInput = z.object({ from: day, to: day }).refine((p) => p.from <= p.to, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export const ReopenInput = z.object({ reason: str(300).min(1, 'Nhập lý do mở chốt') });
export interface PayrollPeriodDto {
  id: string;
  from: string;
  to: string;
  status: 'closed' | 'reopened';
  closedBy: string | null;
  closedAt: number;
  reopenedBy: string | null;
  reopenedAt: number | null;
  reopenReason: string | null;
}

export function payrollNet(r: Pick<PayrollRowDto, 'classPay' | 'ptPay' | 'commission' | 'bonus' | 'salary' | 'penalty' | 'advance'>): number {
  return r.classPay + r.ptPay + r.commission + r.bonus + r.salary - r.penalty - r.advance;
}

// ---------- báo cáo (mục 12)
export interface ReportDto {
  from: string;
  to: string;
  /** Hội viên có gói hiệu lực ở ngày cuối kỳ; hội viên mới (mua gói đầu tiên trong kỳ). */
  activeMembers: number;
  newMembers: number;
  /** Gói bán trong kỳ (không tính gói sinh ra do chuyển nhượng / nâng gói). */
  sold: number;
  upgrades: number;
  transfers: number;
  freezes: number;
  checkins: { total: number; counted: number; members: number };
  /** Tỷ lệ gia hạn: gói hết hạn trong kỳ / trong đó hội viên đã mua gói mới. */
  renewal: { ended: number; renewed: number; rate: number };
  byPlan: { planId: string; name: string; sold: number; charged: number }[];
  charged: number;
  discount: number;
  collected: number;
  refunded: number;
  byMethod: Record<PayMethod, number>;
  byDay: { day: string; collected: number; refunded: number; sales: number; checkins: number }[];
  /** Bán kèm (nước, thực phẩm bổ sung). */
  sales: { count: number; total: number; byMethod: Record<PayMethod, number>; top: { name: string; qty: number; amount: number }[] };
  debtTotal: number;
  debtMembers: number;
  /** Công suất lớp: chỗ đã đặt / sức chứa; có mặt / đã đặt. */
  classes: { classId: string; code: string; name: string; sessions: number; capacity: number; booked: number; attended: number; noShow: number; fillRate: number }[];
  trainers: { staffId: string; name: string; classSessions: number; ptSessions: number; classPay: number; ptPay: number; commission: number }[];
  cash: { kind: CashKind; category: string; amount: number }[];
  cashIn: number;
  cashOut: number;
}
