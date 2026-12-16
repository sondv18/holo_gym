// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền của phòng tập (docs/02-dac-ta.md mục 10).

export type SystemRole = 'owner' | 'manager' | 'frontdesk' | 'cashier' | 'trainer';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'frontdesk', 'cashier', 'trainer'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ phòng tập',
  manager: 'Quản lý',
  frontdesk: 'Lễ tân / tư vấn',
  cashier: 'Kế toán / thu ngân',
  trainer: 'Huấn luyện viên',
};

export type Permission =
  | 'schedule.view' // xem lịch lớp, lịch PT (HLV: của mình)
  | 'schedule.view_all' // xem lịch của mọi HLV
  | 'class.manage' // tạo lớp nhóm, sinh lịch, đổi / hủy buổi
  | 'class.mark' // điểm danh lớp (HLV: lớp mình dạy)
  | 'booking.manage' // đặt / hủy chỗ lớp nhóm cho hội viên
  | 'pt.manage' // hẹn / hủy lịch PT
  | 'pt.confirm' // xác nhận buổi PT đã tập (HLV: buổi của mình)
  | 'member.view'
  | 'member.manage' // hồ sơ hội viên, thẻ, chỉ số
  | 'checkin' // check-in tại quầy
  | 'checkin.void' // hủy lượt check-in nhầm
  | 'membership.sell' // bán gói, gia hạn
  | 'membership.manage' // bảo lưu, chuyển nhượng, nâng gói
  | 'membership.cancel' // hủy gói + ghi có hoàn
  | 'fee.view'
  | 'fee.collect' // phiếu thu
  | 'fee.discount_any' // giảm giá vượt mức không cần duyệt
  | 'fee.void' // hủy phiếu thu, khoản phải thu; khoản điều chỉnh
  | 'fee.refund' // phiếu hoàn tiền
  | 'shop.sell' // bán nước, thực phẩm bổ sung
  | 'stock.manage' // hàng hóa, nhập / điều chỉnh tồn
  | 'locker.manage' // cho thuê / trả tủ đồ
  | 'cash.manage' // thu chi, kiểm két
  | 'payroll.view_all'
  | 'payroll.manage' // thưởng, phạt, tạm ứng, lương cứng
  | 'payroll.close' // chốt kỳ, mở chốt
  | 'report.view'
  | 'audit.view'
  | 'catalog.manage' // chi nhánh, phòng, gói, nhân sự, tủ đồ
  | 'settings.manage' // cài đặt, sao lưu
  | 'users.manage';

const MANAGER: Permission[] = [
  'schedule.view',
  'schedule.view_all',
  'class.manage',
  'class.mark',
  'booking.manage',
  'pt.manage',
  'pt.confirm',
  'member.view',
  'member.manage',
  'checkin',
  'checkin.void',
  'membership.sell',
  'membership.manage',
  'membership.cancel',
  'fee.view',
  'fee.collect',
  'fee.discount_any',
  'fee.void',
  'fee.refund',
  'shop.sell',
  'stock.manage',
  'locker.manage',
  'cash.manage',
  'payroll.view_all',
  'payroll.manage',
  'report.view',
  'audit.view',
  'catalog.manage',
];

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: [...MANAGER, 'payroll.close', 'settings.manage', 'users.manage'],
  manager: MANAGER,
  frontdesk: [
    'schedule.view',
    'schedule.view_all',
    'booking.manage',
    'pt.manage',
    'member.view',
    'member.manage',
    'checkin',
    'membership.sell',
    'membership.manage',
    'fee.view',
    'fee.collect',
    'shop.sell',
    'locker.manage',
  ],
  cashier: ['schedule.view', 'schedule.view_all', 'member.view', 'checkin', 'fee.view', 'fee.collect', 'shop.sell', 'cash.manage'],
  trainer: ['schedule.view', 'class.mark', 'pt.confirm'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
