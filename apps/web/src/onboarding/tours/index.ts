// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Gym. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Quyền (perms) lấy theo menu ở components/Layout.tsx và ROLE_PERMISSIONS ở packages/shared/src/roles.ts.
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Gym',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, ngôn ngữ và danh sách việc cần làm.',
  routes: ['/dashboard'],
  steps: [
    {
      route: '/dashboard',
      title: 'Chào mừng đến HOLO Gym',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn chính của phòng tập. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Check-in, hội viên, lịch tập, lớp nhóm, thu tiền, bán kèm, tủ đồ... Bạn chỉ thấy các màn mà tài khoản được phép dùng; huấn luyện viên chỉ thấy lịch dạy và tiền công của mình.',
      side: 'right',
    },
    {
      target: 'lang-switch',
      optional: true,
      title: 'Tiếng Việt / English',
      body: 'Đổi ngôn ngữ giao diện ngay tại đây. Lưu riêng trên từng máy.',
      side: 'top',
    },
    {
      target: 'onb-checklist',
      route: '/dashboard',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu của phòng tập). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const gymInfo: TourDef = {
  id: 'gym-info',
  title: 'Thông tin phòng tập',
  screen: 'Cài đặt phòng tập',
  summary: 'Tên, địa chỉ, số điện thoại, chính sách phòng tập, tài khoản nhận chuyển khoản.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin phòng tập',
      body: 'Điền tên, địa chỉ, số điện thoại. Các thông tin này hiện trên giao diện và in trên phiếu thu.',
      side: 'bottom',
    },
    {
      target: 'settings-policy',
      optional: true,
      title: 'Chính sách phòng tập',
      body: 'Chặn check-in khi còn nợ, trừ lượt khi vắng lớp / PT, hạn đặt và hủy chỗ lớp, phí chuyển nhượng, tỷ lệ hoàn khi hủy gói, giảm giá tối đa của lễ tân / thu ngân, ngày nghỉ lễ.',
      side: 'top',
    },
    {
      target: 'settings-bank',
      optional: true,
      title: 'Tài khoản nhận chuyển khoản',
      body: 'Chọn ngân hàng và số tài khoản để phiếu thu hiện mã VietQR: hội viên quét là chuyển đúng số tiền.',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu thay đổi',
      body: 'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const catalog: TourDef = {
  id: 'catalog',
  title: 'Gói tập và phòng',
  screen: 'Gói tập & phòng',
  summary: 'Khai báo gói tập (theo thời hạn, theo lượt, PT), phòng / khu tập và chi nhánh.',
  routes: ['/catalog'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'catalog-tabs',
      route: '/catalog',
      title: 'Gói tập, phòng, chi nhánh',
      body: 'Ba thẻ để khai báo gói tập (tháng, quý, năm, theo lượt hoặc gói PT kèm số buổi), phòng / khu tập (sức chứa) và chi nhánh.',
      side: 'bottom',
    },
    {
      target: 'catalog-add',
      title: 'Thêm mới',
      body: 'Bấm "+ Thêm" để tạo gói tập, phòng hoặc chi nhánh theo thẻ đang mở.',
      side: 'bottom',
    },
    {
      target: 'catalog-list',
      optional: true,
      title: 'Danh sách',
      body: 'Bấm vào một dòng để sửa. Gói ngừng bán thì tắt thay vì xóa, gói hội viên đã mua vẫn giữ nguyên.',
      side: 'top',
    },
  ],
};

const staff: TourDef = {
  id: 'staff',
  title: 'Nhân sự và huấn luyện viên',
  screen: 'Nhân sự',
  summary: 'Thêm nhân viên, huấn luyện viên và đơn giá tiền công.',
  routes: ['/staff'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'staff-add',
      route: '/staff',
      title: 'Thêm nhân sự',
      body: 'Thêm nhân viên và đánh dấu ai là huấn luyện viên (dạy lớp nhóm, PT). Mỗi vai trò đăng nhập chỉ thấy các màn được phép.',
      side: 'bottom',
    },
    {
      target: 'staff-list',
      optional: true,
      title: 'Huấn luyện viên và tiền công',
      body: 'Bấm vào một người để sửa đơn giá mỗi buổi lớp, mỗi buổi PT, hoa hồng bán gói và lương cứng. Huấn luyện viên được chọn khi mở lớp và hẹn PT.',
      side: 'top',
    },
  ],
};

const classes: TourDef = {
  id: 'classes',
  title: 'Lớp nhóm',
  screen: 'Lớp nhóm',
  summary: 'Mở lớp yoga, zumba, boxing..., sinh lịch theo tuần, xem sĩ số.',
  routes: ['/classes'],
  perms: ['schedule.view_all'],
  steps: [
    {
      target: 'classes-new',
      route: '/classes',
      optional: true,
      title: 'Mở lớp mới',
      body: 'Chọn tên lớp, phòng, huấn luyện viên, sức chứa và các buổi trong tuần. Phần mềm sinh lịch, chặn trùng phòng, trùng huấn luyện viên.',
      side: 'bottom',
    },
    {
      target: 'classes-filter',
      route: '/classes',
      title: 'Tìm và lọc lớp',
      body: 'Tìm theo mã lớp, tên, bộ môn, huấn luyện viên; lọc theo trạng thái.',
      side: 'bottom',
    },
    {
      target: 'classes-list',
      optional: true,
      title: 'Chi tiết lớp',
      body: 'Bấm vào một lớp để xem các buổi, đặt chỗ cho hội viên, đổi giờ hoặc hủy buổi.',
      side: 'top',
    },
  ],
};

const members: TourDef = {
  id: 'members',
  title: 'Hội viên',
  screen: 'Hội viên',
  summary: 'Hồ sơ hội viên, thẻ, gói đang dùng, gói sắp hết hạn.',
  routes: ['/members'],
  perms: ['member.view'],
  steps: [
    {
      target: 'members-add',
      route: '/members',
      optional: true,
      title: 'Thêm hội viên',
      body: 'Nhập tên, số điện thoại, ngày sinh. Mỗi hội viên có mã thẻ để quét khi check-in.',
      side: 'bottom',
    },
    {
      target: 'members-expiring',
      route: '/members',
      optional: true,
      title: 'Gói sắp hết hạn',
      body: 'Hội viên có gói sắp hết hạn hiện ở đây để gọi nhắc gia hạn.',
      side: 'bottom',
    },
    {
      target: 'members-filter',
      route: '/members',
      title: 'Tìm hội viên',
      body: 'Tìm theo tên, mã thẻ hoặc số điện thoại; lọc theo trạng thái.',
      side: 'bottom',
    },
    {
      target: 'members-list',
      optional: true,
      title: 'Hồ sơ hội viên',
      body: 'Bấm vào một hội viên để bán / gia hạn gói, bảo lưu, chuyển nhượng, nâng gói, hẹn PT, xem lượt vào và công nợ.',
      side: 'top',
    },
  ],
};

const checkin: TourDef = {
  id: 'checkin',
  title: 'Check-in tại quầy',
  screen: 'Check-in',
  summary: 'Quét thẻ hoặc tìm hội viên, kiểm tra gói còn hiệu lực, ghi lượt vào.',
  routes: ['/checkin'],
  perms: ['checkin'],
  steps: [
    {
      target: 'checkin-search',
      route: '/checkin',
      title: 'Quét thẻ hoặc tìm',
      body: 'Quét mã thẻ hoặc gõ tên, số điện thoại rồi Enter. Phần mềm báo gói nào dùng được; gói hết hạn, hết lượt hoặc đang bảo lưu thì nêu lý do và cho bán / gia hạn ngay.',
      side: 'bottom',
    },
    {
      target: 'checkin-today',
      optional: true,
      title: 'Lượt vào hôm nay',
      body: 'Danh sách lượt vào trong ngày. Gói theo lượt chỉ trừ một lượt mỗi ngày; người có quyền có thể hủy lượt quét nhầm.',
      side: 'left',
    },
  ],
};

const schedule: TourDef = {
  id: 'schedule',
  title: 'Lịch tập và điểm danh',
  screen: 'Lịch tập',
  summary: 'Buổi lớp nhóm và buổi PT trong tuần, điểm danh lớp, xác nhận buổi PT.',
  routes: ['/schedule'],
  perms: ['schedule.view'],
  steps: [
    {
      target: 'schedule-week',
      route: '/schedule',
      title: 'Chọn tuần',
      body: 'Xem tuần trước, tuần sau hoặc quay về tuần này. Ngày hôm nay có viền màu.',
      side: 'bottom',
    },
    {
      target: 'schedule-filter',
      optional: true,
      title: 'Lọc theo huấn luyện viên, phòng',
      body: 'Xem lịch của một huấn luyện viên hoặc một phòng. Huấn luyện viên chỉ thấy lịch của mình.',
      side: 'bottom',
    },
    {
      target: 'schedule-session',
      optional: true,
      title: 'Điểm danh một buổi',
      body: 'Bấm vào buổi lớp: đánh dấu hội viên có mặt / vắng. Buổi PT: xác nhận đã tập để trừ buổi của gói PT và tính tiền công.',
      side: 'right',
    },
    {
      target: 'schedule-grid',
      title: 'Lịch trong tuần',
      body: 'Buổi xanh lá đã điểm danh, buổi màu chủ đạo chưa diễn ra, buổi đỏ đã hủy.',
      side: 'top',
    },
  ],
};

const fees: TourDef = {
  id: 'fees',
  title: 'Thu tiền và gia hạn',
  screen: 'Thu tiền',
  summary: 'Công nợ từng hội viên, phiếu thu / phiếu chi, xuất Excel.',
  routes: ['/fees'],
  perms: ['fee.view'],
  steps: [
    {
      target: 'fees-tabs',
      route: '/fees',
      title: 'Công nợ, phiếu thu',
      body: 'Công nợ: ai còn nợ bao nhiêu. Phiếu thu, phiếu chi: in lại, hủy có lý do.',
      side: 'bottom',
    },
    {
      target: 'fees-debts',
      title: 'Ai còn nợ',
      body: 'Tìm hội viên, xem tổng nợ. Bán / gia hạn gói và thu tiền ở hồ sơ hội viên hoặc ngay tại màn Check-in: tiền mặt, chuyển khoản VietQR hoặc thẻ, in phiếu 58/80 mm.',
      side: 'bottom',
    },
    {
      target: 'fees-export',
      title: 'Xuất Excel',
      body: 'Tải danh sách công nợ về máy để gọi nhắc hội viên hoặc gửi kế toán.',
      side: 'left',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Thực thu, gói bán mới, gia hạn, lượt check-in, công nợ; in và xuất Excel.',
  routes: ['/dashboard'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-filter',
      route: '/dashboard',
      title: 'Chọn kỳ báo cáo',
      body: 'Hôm nay, tuần này, tháng này, tháng trước hoặc khoảng ngày tùy ý.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu chính',
      body: 'Đã thu, gói bán mới, tỷ lệ gia hạn, lượt check-in, công nợ. Bên dưới là thực thu theo ngày, sĩ số lớp và số buổi của huấn luyện viên.',
      side: 'bottom',
    },
    {
      target: 'reports-export',
      title: 'In và xuất Excel',
      body: 'In báo cáo hoặc tải file Excel để lưu trữ, gửi kế toán.',
      side: 'left',
    },
  ],
};

export const TOURS: TourDef[] = [welcome, gymInfo, catalog, staff, classes, members, checkin, schedule, fees, reports];

/**
 * Hành trình đầy đủ theo thứ tự nghiệp vụ phòng tập: cài đặt → gói tập, nhân sự / HLV, lớp nhóm → hội viên
 * → check-in, lịch tập → thu tiền, gia hạn → báo cáo. Màn người dùng không có quyền thì tự bỏ qua
 * (huấn luyện viên: Tổng quan → Lịch tập).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt phòng tập, gói tập, lớp nhóm, hội viên tới check-in, thu tiền và xem báo cáo.',
  tourIds: ['welcome', 'gym-info', 'catalog', 'staff', 'classes', 'members', 'checkin', 'schedule', 'fees', 'reports'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ phòng tập, xem CHECKLIST_PERM). Mọi việc tính từ dữ liệu thật (facts.ts). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'gym-info', title: 'Điền thông tin phòng tập', tourId: 'gym-info', fact: 'gymInfo' },
  { id: 'first-plan', title: 'Tạo gói tập đầu tiên', tourId: 'catalog', fact: 'hasPlan' },
  { id: 'first-member', title: 'Thêm hội viên đầu tiên', tourId: 'members', fact: 'hasMember' },
  { id: 'first-membership', title: 'Bán gói cho hội viên', tourId: 'members', fact: 'hasMembership' },
  { id: 'first-checkin', title: 'Check-in lượt vào đầu tiên', tourId: 'checkin', fact: 'hasCheckin' },
  { id: 'first-payment', title: 'Thu tiền lần đầu', tourId: 'fees', fact: 'hasPayment' },
];

/** Quyền cần có để thấy checklist người mới (chủ phòng tập). */
export const CHECKLIST_PERM = 'settings.manage';
