// SPDX-License-Identifier: GPL-3.0-or-later
// Lõi phòng tập (docs/02-dac-ta.md): danh mục, gói tập, hội viên, check-in, lớp nhóm, PT, thu tiền, bán kèm, tủ đồ.
// Tiền là số nguyên đồng; lịch = ngày YYYY-MM-DD theo múi giờ cơ sở + phút trong ngày; mốc thời gian khác ms UTC.
import { z } from 'zod';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(10_000_000_000);
const id = z.string().min(1).max(64);
const optId = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v || null);
export const DayStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ không hợp lệ (HH:MM)');
const reason = (msg: string) => str(300).min(1, msg);
const clientKey = z.string().min(8).max(64);

// ---------- thanh toán
export const PAY_METHODS = ['cash', 'transfer', 'card'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };

// ---------- danh mục
export const BranchInput = z.object({ name: str(120).min(1, 'Nhập tên chi nhánh'), address: str(300).default(''), active: z.boolean().default(true) });
export interface BranchDto extends z.infer<typeof BranchInput> {
  id: string;
}

export const RoomInput = z.object({
  branchId: id,
  name: str(80).min(1, 'Nhập tên phòng / khu tập'),
  capacity: z.number().int().min(0).max(1000).default(0),
  active: z.boolean().default(true),
});
export interface RoomDto extends z.infer<typeof RoomInput> {
  id: string;
  branchName: string;
}

/** BR-01: gói theo thời hạn (không giới hạn lượt), theo số lượt, gói PT (số buổi tập 1-1). */
export const PLAN_KINDS = ['time', 'visits', 'pt'] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];
export const PLAN_KIND_LABELS: Record<PlanKind, string> = { time: 'Theo thời hạn', visits: 'Theo số buổi', pt: 'Gói PT' };
export const PlanInput = z
  .object({
    code: str(30).default(''),
    name: str(120).min(1, 'Nhập tên gói'),
    kind: z.enum(PLAN_KINDS),
    /** Thời hạn sử dụng (ngày) tính từ ngày kích hoạt. */
    days: z.number().int().min(1, 'Thời hạn tối thiểu 1 ngày').max(3660),
    /** Số lượt (gói buổi) hoặc số buổi PT; 0 với gói thời hạn. */
    visits: z.number().int().min(0).max(1000).default(0),
    price: money,
    /** Chi nhánh được vào; null = mọi chi nhánh. */
    branchId: optId,
    /** Được đặt chỗ lớp nhóm. */
    allowClasses: z.boolean().default(true),
    /** Tổng số ngày được bảo lưu (0 = không cho bảo lưu). */
    maxFreezeDays: z.number().int().min(0).max(3660).default(0),
    description: str(1000).default(''),
    active: z.boolean().default(true),
  })
  .refine((p) => p.kind === 'time' || p.visits > 0, { message: 'Nhập số buổi của gói', path: ['visits'] });
export interface PlanDto {
  id: string;
  code: string;
  name: string;
  kind: PlanKind;
  days: number;
  visits: number;
  price: number;
  branchId: string | null;
  branchName: string | null;
  allowClasses: boolean;
  maxFreezeDays: number;
  description: string;
  active: boolean;
}

export const StaffInput = z.object({
  name: str(80).min(1, 'Nhập tên'),
  phone: str(30).default(''),
  userId: optId,
  /** Huấn luyện viên (dạy lớp nhóm, PT). */
  isTrainer: z.boolean().default(true),
  /** BR-22: tiền mỗi buổi PT đã tập. */
  ptRate: money.default(0),
  /** BR-19: tiền mỗi buổi lớp nhóm đã dạy (lớp có thể đặt riêng). */
  classRate: money.default(0),
  /** BR-05: phần trăm hoa hồng trên doanh số gói bán được. */
  salePercent: z.number().min(0).max(100).default(0),
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
});
export interface StaffDto extends z.infer<typeof StaffInput> {
  id: string;
}

// ---------- hội viên
export const MEMBER_STATUSES = ['lead', 'active', 'inactive'] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];
export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = { lead: 'Tiềm năng', active: 'Đang tập', inactive: 'Ngừng tập' };
export const GENDERS = ['', 'male', 'female', 'other'] as const;
export const GENDER_LABELS: Record<string, string> = { '': '—', male: 'Nam', female: 'Nữ', other: 'Khác' };
const phone = str(20)
  .default('')
  .transform((v) => v.replace(/[^\d+]/g, ''));
export const MemberInput = z.object({
  name: str(100).min(1, 'Nhập họ tên hội viên'),
  gender: z.enum(GENDERS).default(''),
  birthDay: z.union([DayStr, z.literal('')]).default(''),
  phone,
  email: str(120).default(''),
  emergencyName: str(100).default(''),
  emergencyPhone: phone,
  branchId: optId,
  source: str(80).default(''),
  /** Đồng ý ghi chỉ số cơ thể (BR-38, tự nguyện). */
  metricsConsent: z.boolean().default(false),
  status: z.enum(MEMBER_STATUSES).default('lead'),
  note: str(1000).default(''),
});
export interface MemberDto extends z.infer<typeof MemberInput> {
  id: string;
  code: string;
  /** Mã thẻ / QR dùng khi check-in (BR-06). */
  cardCode: string;
  /** Công nợ: dương = còn nợ, âm = đang dư. */
  balance: number;
  /** Gói đang hiệu lực hôm nay (tên ngắn). */
  activePlans: string[];
  /** Hạn xa nhất của các gói còn dùng được. */
  validUntil: string | null;
  createdAt: number;
}
export const CardInput = z.object({ cardCode: str(40).min(3, 'Mã thẻ tối thiểu 3 ký tự').regex(/^[A-Za-z0-9_-]+$/, 'Mã thẻ chỉ gồm chữ không dấu, số, - _'), reason: reason('Nhập lý do đổi thẻ') });
export const MetricInput = z.object({
  day: DayStr,
  weight: z.number().min(0).max(500).nullish(),
  bodyFat: z.number().min(0).max(100).nullish(),
  muscle: z.number().min(0).max(300).nullish(),
  waist: z.number().min(0).max(300).nullish(),
  note: str(500).default(''),
});
export interface MetricDto {
  id: string;
  day: string;
  weight: number | null;
  bodyFat: number | null;
  muscle: number | null;
  waist: number | null;
  note: string;
  createdBy: string | null;
}

// ---------- gói của hội viên
export const MS_STATUSES = ['active', 'transferred', 'upgraded', 'cancelled'] as const;
export type MsStatus = (typeof MS_STATUSES)[number];
/** Trạng thái hiển thị: suy ra từ ngày, lượt, bảo lưu. */
export type MsState = 'pending' | 'valid' | 'frozen' | 'used_up' | 'expired' | 'transferred' | 'upgraded' | 'cancelled';
export const MS_STATE_LABELS: Record<MsState, string> = {
  pending: 'Chưa kích hoạt',
  valid: 'Đang hiệu lực',
  frozen: 'Đang bảo lưu',
  used_up: 'Hết buổi',
  expired: 'Hết hạn',
  transferred: 'Đã chuyển nhượng',
  upgraded: 'Đã nâng gói',
  cancelled: 'Đã hủy',
};
export const SellInput = z.object({
  clientKey,
  memberId: id,
  planId: id,
  /** Ngày kích hoạt; trống = hôm nay, hoặc nối tiếp gói cùng loại đang dùng khi gia hạn (BR-12). */
  startDay: DayStr.optional(),
  /** PT phụ trách (gói PT). */
  trainerId: optId,
  /** Người bán, tính hoa hồng doanh số (BR-05). */
  sellerId: optId,
  discount: money.default(0),
  discountReason: str(300).default(''),
  note: str(500).default(''),
});
export const FreezeInput = z.object({ from: DayStr, until: DayStr, reason: reason('Nhập lý do bảo lưu') }).refine((v) => v.from <= v.until, {
  message: 'Ngày bắt đầu phải trước ngày kết thúc',
});
export const UnfreezeInput = z.object({ day: DayStr.optional() });
export const TransferInput = z.object({
  clientKey,
  toMemberId: id,
  fee: money,
  /** Ai trả phí chuyển nhượng. */
  feePayer: z.enum(['from', 'to']).default('to'),
  reason: reason('Nhập lý do chuyển nhượng'),
});
export const UpgradeInput = z.object({
  clientKey,
  planId: id,
  sellerId: optId,
  trainerId: optId,
  discount: money.default(0),
  discountReason: str(300).default(''),
  reason: reason('Nhập lý do nâng gói'),
});
export const MsCancelInput = z.object({ reason: reason('Nhập lý do hủy gói'), refundPercent: z.number().int().min(0).max(100).optional() });
export interface MembershipDto {
  id: string;
  code: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  planId: string;
  planName: string;
  kind: PlanKind;
  branchId: string | null;
  allowClasses: boolean;
  price: number;
  /** Thành tiền đã lập phải thu (sau giảm giá). */
  net: number;
  visitsTotal: number;
  visitsUsed: number;
  /** Lượt / buổi còn lại; null với gói thời hạn. */
  visitsLeft: number | null;
  /** Buổi PT đã lên lịch chưa tập. */
  ptScheduled: number;
  startDay: string;
  endDay: string;
  status: MsStatus;
  state: MsState;
  freezeDaysUsed: number;
  maxFreezeDays: number;
  freezes: { id: string; from: string; until: string; days: number; reason: string }[];
  trainerId: string | null;
  trainerName: string | null;
  sellerId: string | null;
  sellerName: string | null;
  commission: number;
  fromMembershipId: string | null;
  toMembershipId: string | null;
  endReason: string | null;
  /** Giá trị phần còn lại (dùng khi nâng gói / hủy). */
  remainingValue: number;
  createdAt: number;
}

// ---------- check-in
export const CheckinInput = z.object({
  clientKey,
  memberId: id,
  /** Chọn gói cụ thể; trống = tự chọn theo BR-08. */
  membershipId: optId,
  branchId: optId,
  method: z.enum(['search', 'qr']).default('search'),
});
export const LookupInput = z.object({ q: str(80).min(1) });
export interface CheckinDto {
  id: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  membershipId: string;
  membershipCode: string;
  planName: string;
  planKind: PlanKind;
  branchName: string;
  day: string;
  at: number;
  method: 'search' | 'qr';
  /** Lần này có trừ lượt không (BR-08). */
  counted: boolean;
  status: 'ok' | 'void';
  voidReason: string | null;
  createdBy: string | null;
  /** Lượt còn lại sau check-in (null = gói thời hạn). */
  visitsLeft: number | null;
  endDay: string;
  /** Lần đầu trong ngày hay vào lại (không trừ thêm). */
  repeat: boolean;
  /** Công nợ hiện tại của hội viên (cảnh báo). */
  balance: number;
}
/** Kết quả kiểm tra gói lúc check-in: gói nào dùng được, gói nào không và vì sao. */
export interface EntryCheckDto {
  member: MemberDto;
  usable: { membershipId: string; code: string; planName: string; kind: PlanKind; endDay: string; visitsLeft: number | null; checkedInToday: boolean }[];
  blocked: { membershipId: string; code: string; planName: string; reason: string }[];
  todayCheckins: number;
}

// ---------- lớp nhóm & buổi lớp
export const PatternItem = z.object({ weekday: z.number().int().min(1).max(7), start: hm });
export type PatternItem = z.infer<typeof PatternItem>;
export const CLASS_STATUSES = ['open', 'finished', 'cancelled'] as const;
export type ClassStatus = (typeof CLASS_STATUSES)[number];
export const ClassInput = z
  .object({
    code: str(30).min(1, 'Nhập mã lớp'),
    name: str(120).min(1, 'Nhập tên lớp'),
    /** Bộ môn: yoga, zumba, aerobic… */
    style: str(60).default(''),
    branchId: id,
    roomId: optId,
    coachId: optId,
    capacity: z.number().int().min(1).max(1000),
    startDay: DayStr,
    endDay: DayStr,
    minutes: z.number().int().min(10).max(600),
    /** Tiền mỗi buổi cho HLV; null = theo HLV. */
    coachRate: money.nullish().transform((v) => (v === undefined ? null : v)),
    pattern: z.array(PatternItem).max(21).default([]),
    status: z.enum(['open', 'finished']).default('open'),
    note: str(1000).default(''),
  })
  .refine((c) => c.startDay <= c.endDay, { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['endDay'] });
export interface ClassDto {
  id: string;
  code: string;
  name: string;
  style: string;
  branchId: string;
  branchName: string;
  roomId: string | null;
  roomName: string | null;
  coachId: string | null;
  coachName: string | null;
  capacity: number;
  startDay: string;
  endDay: string;
  minutes: number;
  coachRate: number | null;
  pattern: PatternItem[];
  status: ClassStatus;
  note: string;
  sessionsPlanned: number;
  sessionsDone: number;
  cancelReason: string | null;
}
export const SESSION_STATUSES = ['scheduled', 'done', 'cancelled'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export interface SessionDto {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  style: string;
  branchId: string;
  day: string;
  startMin: number;
  endMin: number;
  roomId: string | null;
  roomName: string | null;
  coachId: string | null;
  coachName: string | null;
  capacity: number;
  booked: number;
  status: SessionStatus;
  coachPay: number;
  cancelReason: string | null;
}
export const SessionEditInput = z.object({ day: DayStr, start: hm, minutes: z.number().int().min(10).max(600), roomId: optId, coachId: optId, reason: reason('Nhập lý do đổi lịch') });
export const SessionCancelInput = z.object({ reason: reason('Nhập lý do hủy buổi') });
export const ClassCancelInput = z.object({ reason: reason('Nhập lý do hủy lớp') });

export const BOOKING_STATUSES = ['booked', 'cancelled', 'attended', 'no_show'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const BOOKING_LABELS: Record<BookingStatus, string> = { booked: 'Đã đặt', cancelled: 'Đã hủy', attended: 'Có mặt', no_show: 'Vắng không báo' };
export const BookInput = z.object({ clientKey, sessionId: id, memberId: id, membershipId: optId });
export const BookCancelInput = z.object({ reason: str(300).default('') });
export const MarkClassInput = z.object({ items: z.array(z.object({ bookingId: id, status: z.enum(['attended', 'no_show']) })).max(1000) });
export interface BookingDto {
  id: string;
  sessionId: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  membershipId: string;
  membershipCode: string;
  status: BookingStatus;
  counted: boolean;
  day: string;
  startMin: number;
  className: string;
  createdAt: number;
  cancelReason: string | null;
}
export interface SessionDetailDto extends SessionDto {
  bookings: BookingDto[];
  canMark: boolean;
  locked: boolean;
}

// ---------- PT
export const PT_STATUSES = ['scheduled', 'done', 'no_show', 'cancelled'] as const;
export type PtStatus = (typeof PT_STATUSES)[number];
export const PT_LABELS: Record<PtStatus, string> = { scheduled: 'Đã hẹn', done: 'Đã tập', no_show: 'Vắng không báo', cancelled: 'Đã hủy' };
export const PtInput = z.object({
  clientKey,
  membershipId: id,
  trainerId: optId,
  roomId: optId,
  day: DayStr,
  start: hm,
  minutes: z.number().int().min(15).max(300).default(60),
  note: str(300).default(''),
});
export const PtConfirmInput = z.object({ status: z.enum(['done', 'no_show']), note: str(300).default('') });
export const PtCancelInput = z.object({ reason: reason('Nhập lý do hủy buổi PT') });
export interface PtSessionDto {
  id: string;
  membershipId: string;
  membershipCode: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  trainerId: string;
  trainerName: string;
  branchId: string;
  roomId: string | null;
  roomName: string | null;
  day: string;
  startMin: number;
  endMin: number;
  status: PtStatus;
  ptPay: number;
  /** Buổi này có trừ vào gói không. */
  counted: boolean;
  note: string;
  cancelReason: string | null;
}

// ---------- thu tiền
export const CHARGE_KINDS = ['plan', 'upgrade', 'transfer_fee', 'locker', 'deposit', 'adjust', 'credit'] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];
export const CHARGE_KIND_LABELS: Record<ChargeKind, string> = {
  plan: 'Tiền gói tập',
  upgrade: 'Nâng gói',
  transfer_fee: 'Phí chuyển nhượng',
  locker: 'Thuê tủ đồ',
  deposit: 'Cọc tủ đồ',
  adjust: 'Điều chỉnh',
  credit: 'Ghi có',
};
export const AdjustInput = z.object({
  memberId: id,
  membershipId: optId,
  amount: z
    .number()
    .int()
    .min(-10_000_000_000)
    .max(10_000_000_000)
    .refine((v) => v !== 0, 'Nhập số tiền'),
  reason: reason('Nhập lý do điều chỉnh'),
});
export const VoidInput = z.object({ reason: reason('Nhập lý do hủy') });
export const ReceiptInput = z.object({
  clientKey,
  memberId: id,
  membershipId: optId,
  amount: money.min(1, 'Nhập số tiền'),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
});
export const RefundInput = z.object({
  clientKey,
  memberId: id,
  amount: money.min(1, 'Nhập số tiền'),
  method: z.enum(PAY_METHODS).default('cash'),
  reason: reason('Nhập lý do hoàn tiền'),
});
export interface ChargeDto {
  id: string;
  memberId: string;
  membershipId: string | null;
  membershipCode: string | null;
  kind: ChargeKind;
  amount: number;
  discount: number;
  discountReason: string;
  net: number;
  note: string;
  day: string;
  status: 'open' | 'void';
  voidReason: string | null;
  createdBy: string | null;
  createdAt: number;
}
export interface PaymentDto {
  id: string;
  code: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  kind: 'receipt' | 'refund';
  day: string;
  method: PayMethod;
  amount: number;
  note: string;
  status: 'done' | 'void';
  voidReason: string | null;
  createdBy: string | null;
  createdAt: number;
}
export interface DebtRowDto {
  memberId: string;
  code: string;
  name: string;
  phone: string;
  charged: number;
  paid: number;
  refunded: number;
  balance: number;
}

// ---------- bán kèm
export const PRODUCT_CATEGORIES = ['drink', 'supplement', 'accessory', 'other'] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = { drink: 'Nước uống', supplement: 'Thực phẩm bổ sung', accessory: 'Phụ kiện', other: 'Khác' };
export const ProductInput = z.object({
  sku: str(40).default(''),
  name: str(120).min(1, 'Nhập tên hàng'),
  category: z.enum(PRODUCT_CATEGORIES).default('drink'),
  unit: str(20).default(''),
  price: money,
  active: z.boolean().default(true),
});
export interface ProductDto extends z.infer<typeof ProductInput> {
  id: string;
  stock: number;
}
export const StockInput = z.object({ productId: id, qty: z.number().int().min(-100000).max(100000).refine((v) => v !== 0, 'Nhập số lượng'), note: str(300).default('') });
export const SaleInput = z.object({
  clientKey,
  memberId: optId,
  branchId: optId,
  items: z.array(z.object({ productId: id, qty: z.number().int().min(1).max(1000) })).min(1, 'Chọn hàng').max(100),
  discount: money.default(0),
  discountReason: str(300).default(''),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
});
export interface SaleDto {
  id: string;
  code: string;
  memberId: string | null;
  memberName: string | null;
  day: string;
  method: PayMethod;
  subtotal: number;
  discount: number;
  total: number;
  items: { productId: string; name: string; qty: number; price: number; amount: number }[];
  status: 'done' | 'void';
  voidReason: string | null;
  createdBy: string | null;
  createdAt: number;
}

// ---------- tủ đồ
export const LockerInput = z.object({ branchId: id, code: str(20).min(1, 'Nhập số tủ'), active: z.boolean().default(true), note: str(200).default('') });
export interface LockerDto extends z.infer<typeof LockerInput> {
  id: string;
  branchName: string;
  rental: LockerRentalDto | null;
}
export const RentInput = z
  .object({ clientKey, lockerId: id, memberId: id, from: DayStr, until: DayStr, fee: money, deposit: money.default(0) })
  .refine((v) => v.from <= v.until, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export const ReturnInput = z.object({ keepDeposit: z.boolean().default(false), reason: str(300).default('') });
export interface LockerRentalDto {
  id: string;
  lockerId: string;
  lockerCode: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  from: string;
  until: string;
  fee: number;
  deposit: number;
  status: 'active' | 'returned';
  depositKept: boolean;
  returnedAt: number | null;
}

export interface MemberDetailDto {
  member: MemberDto;
  memberships: MembershipDto[];
  charges: ChargeDto[];
  payments: PaymentDto[];
  checkins: CheckinDto[];
  bookings: BookingDto[];
  pt: PtSessionDto[];
  metrics: MetricDto[];
  lockers: LockerRentalDto[];
  sales: SaleDto[];
  totals: { charged: number; paid: number; refunded: number; balance: number };
}

// ---------- chính sách
export const PolicySchema = z.object({
  /** BR-23 khoản giảm giá: % tối đa không cần quyền quản lý. */
  maxDiscountPercent: z.number().int().min(0).max(100).default(10),
  /** BR-15: tỷ lệ hoàn (%) giá trị còn lại khi hủy gói. */
  refundPercent: z.number().int().min(0).max(100).default(0),
  /** BR-14: phí chuyển nhượng gói gợi ý. */
  transferFee: money.default(200_000),
  /** BR-10: chặn check-in khi hội viên đang nợ. */
  blockDebtCheckin: z.boolean().default(false),
  /** BR-17: mở đặt chỗ lớp trước tối đa số ngày. */
  bookAheadDays: z.number().int().min(0).max(60).default(7),
  /** BR-18: hủy đặt chỗ phải trước giờ lớp tối thiểu số phút. */
  cancelBeforeMinutes: z.number().int().min(0).max(2880).default(60),
  /** BR-19: vắng lớp không báo vẫn trừ một lượt (gói theo số buổi). */
  noShowCountsVisit: z.boolean().default(false),
  /** BR-22: vắng buổi PT không báo vẫn trừ buổi. */
  ptNoShowCounts: z.boolean().default(true),
  /** BR-37: nhắc gói sắp hết hạn trong số ngày. */
  expiryRemindDays: z.number().int().min(0).max(90).default(7),
  /** BR-16: ngày nghỉ lễ, bỏ qua khi sinh lịch lớp. */
  holidays: z.array(DayStr).max(366).default([]),
});
export type Policy = z.infer<typeof PolicySchema>;

// ---------- hàm thuần (dùng chung server, giao diện, test)
/** Ngày yyyy-mm-dd theo múi giờ (không phụ thuộc múi giờ của máy). */
export function dayOf(ms: number, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const get = (k: string) => p.find((x) => x.type === k)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
/** Phút trong ngày theo múi giờ. */
export function minuteOf(ms: number, timeZone?: string): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: timeZone || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const get = (k: string) => Number(p.find((x) => x.type === k)!.value);
  return get('hour') * 60 + get('minute');
}
export const hmToMin = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
export const minToHm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Số ngày từ a đến b (b − a). */
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** Thứ trong tuần: 1 = thứ Hai … 7 = Chủ nhật. */
export function weekdayOf(day: string): number {
  const w = new Date(`${day}T00:00:00Z`).getUTCDay();
  return w === 0 ? 7 : w;
}
/** Hai khoảng giờ [a1,a2) và [b1,b2) có giao nhau không. Chạm mép không tính trùng. */
export const overlaps = (a1: number, a2: number, b1: number, b2: number): boolean => a1 < b2 && b1 < a2;
/** BR-02: ngày hết hạn = ngày kích hoạt + số ngày − 1. */
export const endDayOf = (startDay: string, days: number): string => addDays(startDay, days - 1);
/**
 * BR-16: ngày giờ các buổi theo mẫu tuần, từ ngày bắt đầu đến hết ngày kết thúc, bỏ ngày nghỉ lễ.
 * Giới hạn 2 năm, 1000 buổi.
 */
export function planDates(startDay: string, endDay: string, pattern: PatternItem[], minutes: number, holidays: string[] = []): { day: string; startMin: number; endMin: number }[] {
  const out: { day: string; startMin: number; endMin: number }[] = [];
  if (!pattern.length) return out;
  const skip = new Set(holidays);
  const sorted = [...pattern].sort((a, b) => a.weekday - b.weekday || hmToMin(a.start) - hmToMin(b.start));
  for (let d = startDay, i = 0; d <= endDay && i < 366 * 2 && out.length < 1000; d = addDays(d, 1), i++) {
    if (skip.has(d)) continue;
    const wd = weekdayOf(d);
    for (const p of sorted) {
      if (p.weekday !== wd) continue;
      const s = hmToMin(p.start);
      out.push({ day: d, startMin: s, endMin: s + minutes });
    }
  }
  return out;
}
/** Chia tiền theo tỷ lệ, làm tròn đến đồng. */
export const prorate = (amount: number, part: number, whole: number): number => (whole <= 0 ? 0 : Math.round((amount * part) / whole));

/**
 * BR-13/15: giá trị còn lại của gói = thành tiền × phần còn lại.
 * Gói thời hạn: theo số ngày còn lại (tính cả hôm nay) / tổng ngày; gói lượt / PT: theo lượt còn lại / tổng lượt,
 * nhưng không vượt phần ngày còn lại (gói lượt cũng mất giá trị khi gần hết hạn).
 */
export function remainingValue(p: { kind: PlanKind; net: number; startDay: string; endDay: string; visitsTotal: number; visitsUsed: number; today: string }): number {
  if (p.net <= 0) return 0;
  const total = daysBetween(p.startDay, p.endDay) + 1;
  const from = p.today < p.startDay ? p.startDay : p.today;
  const daysLeft = Math.max(0, daysBetween(from, p.endDay) + 1);
  const byDays = prorate(p.net, Math.min(daysLeft, total), total);
  if (p.kind === 'time') return byDays;
  const left = Math.max(0, p.visitsTotal - p.visitsUsed);
  return Math.min(byDays, prorate(p.net, left, p.visitsTotal));
}

/** BR-05: hoa hồng doanh số = thành tiền × % (làm tròn đồng). */
export const commissionOf = (net: number, percent: number): number => Math.max(0, Math.round((net * percent) / 100));
