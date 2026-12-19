// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/.
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Hướng dẫn từng bước': 'Step-by-step guides',
  'Bấm "Xem" để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  'Màn này chưa có hướng dẫn từng bước. Xem tất cả hướng dẫn?': 'This screen has no walkthrough yet. See all guides?',
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Điền thông tin phòng tập': 'Fill in gym details',
  'Tạo gói tập đầu tiên': 'Create your first membership plan',
  'Thêm hội viên đầu tiên': 'Add your first member',
  'Bán gói cho hội viên': 'Sell a plan to a member',
  'Check-in lượt vào đầu tiên': 'Check in the first visit',
  'Thu tiền lần đầu': 'Take the first payment',
  // Tour: Chào mừng
  'Chào mừng đến HOLO Gym': 'Welcome to HOLO Gym',
  'Làm quen menu, ngôn ngữ và danh sách việc cần làm.': 'Get to know the menu, languages and the to-do list.',
  'Hướng dẫn sẽ đi lần lượt qua các màn chính của phòng tập. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'This guide walks through the main screens of your gym. Click "Next" to continue, "Skip" to stop; reopen and continue anytime from Guide.',
  'Menu chính': 'Main menu',
  'Check-in, hội viên, lịch tập, lớp nhóm, thu tiền, bán kèm, tủ đồ... Bạn chỉ thấy các màn mà tài khoản được phép dùng; huấn luyện viên chỉ thấy lịch dạy và tiền công của mình.':
    'Check-in, members, schedule, group classes, payments, retail, lockers... You only see the screens your account may use; trainers see only their own schedule and pay.',
  'Tiếng Việt / English': 'Vietnamese / English',
  'Đổi ngôn ngữ giao diện ngay tại đây. Lưu riêng trên từng máy.': 'Switch the interface language here. Saved separately on each device.',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu của phòng tập). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off when done (based on your gym data). Click a task for a step-by-step walkthrough.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner starts the guide from the current screen to the end, or for that screen only. The Guide page in the menu replays everything or continues where you stopped.',
  // Tour: Cài đặt phòng tập
  'Thông tin phòng tập': 'Gym details',
  'Cài đặt phòng tập': 'Gym settings',
  'Tên, địa chỉ, số điện thoại, chính sách phòng tập, tài khoản nhận chuyển khoản.': 'Name, address, phone, gym policy, bank account for transfers.',
  'Điền tên, địa chỉ, số điện thoại. Các thông tin này hiện trên giao diện và in trên phiếu thu.':
    'Enter the name, address and phone number. They appear in the app and on printed receipts.',
  'Chính sách phòng tập': 'Gym policy',
  'Chặn check-in khi còn nợ, trừ lượt khi vắng lớp / PT, hạn đặt và hủy chỗ lớp, phí chuyển nhượng, tỷ lệ hoàn khi hủy gói, giảm giá tối đa của lễ tân / thu ngân, ngày nghỉ lễ.':
    'Block check-in on unpaid balances, deduct visits for class / PT no-shows, booking and cancellation windows, transfer fee, refund rate on cancellation, maximum discount for front desk / cashiers, holidays.',
  'Tài khoản nhận chuyển khoản': 'Bank account for transfers',
  'Chọn ngân hàng và số tài khoản để phiếu thu hiện mã VietQR: hội viên quét là chuyển đúng số tiền.':
    'Choose the bank and account number so receipts show a VietQR code: members scan it to pay the exact amount.',
  'Lưu thay đổi': 'Save changes',
  'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.':
    'Click "Save changes" after editing. This to-do item ticks itself off once a phone number or address is set.',
  // Tour: Gói tập và phòng
  'Gói tập và phòng': 'Plans and rooms',
  'Gói tập & phòng': 'Plans & rooms',
  'Khai báo gói tập (theo thời hạn, theo lượt, PT), phòng / khu tập và chi nhánh.': 'Set up membership plans (time-based, visit packs, PT), rooms / areas and branches.',
  'Gói tập, phòng, chi nhánh': 'Plans, rooms, branches',
  'Ba thẻ để khai báo gói tập (tháng, quý, năm, theo lượt hoặc gói PT kèm số buổi), phòng / khu tập (sức chứa) và chi nhánh.':
    'Three tabs to set up plans (monthly, quarterly, yearly, visit packs or PT packages with sessions), rooms / areas (capacity) and branches.',
  'Thêm mới': 'Add new',
  'Bấm "+ Thêm" để tạo gói tập, phòng hoặc chi nhánh theo thẻ đang mở.': 'Click "+ Add" to create a plan, room or branch for the open tab.',
  'Danh sách': 'List',
  'Bấm vào một dòng để sửa. Gói ngừng bán thì tắt thay vì xóa, gói hội viên đã mua vẫn giữ nguyên.':
    'Click a row to edit. Turn off plans you no longer sell instead of deleting them; members keep the plans they bought.',
  // Tour: Nhân sự
  'Nhân sự và huấn luyện viên': 'Staff and trainers',
  'Nhân sự': 'Staff',
  'Thêm nhân viên, huấn luyện viên và đơn giá tiền công.': 'Add staff, trainers and their pay rates.',
  'Thêm nhân sự': 'Add staff',
  'Thêm nhân viên và đánh dấu ai là huấn luyện viên (dạy lớp nhóm, PT). Mỗi vai trò đăng nhập chỉ thấy các màn được phép.':
    'Add staff and mark who is a trainer (group classes, PT). Each sign-in role only sees the screens it is allowed to use.',
  'Huấn luyện viên và tiền công': 'Trainers and pay',
  'Bấm vào một người để sửa đơn giá mỗi buổi lớp, mỗi buổi PT, hoa hồng bán gói và lương cứng. Huấn luyện viên được chọn khi mở lớp và hẹn PT.':
    'Click a person to edit the rate per class session, per PT session, plan sales commission and base salary. Trainers are picked when opening classes and booking PT.',
  // Tour: Lớp nhóm
  'Lớp nhóm': 'Group classes',
  'Mở lớp yoga, zumba, boxing..., sinh lịch theo tuần, xem sĩ số.': 'Open yoga, zumba, boxing... classes, generate weekly sessions, see attendance.',
  'Mở lớp mới': 'Open a new class',
  'Chọn tên lớp, phòng, huấn luyện viên, sức chứa và các buổi trong tuần. Phần mềm sinh lịch, chặn trùng phòng, trùng huấn luyện viên.':
    'Choose the class name, room, trainer, capacity and weekdays. Sessions are generated and room or trainer clashes are blocked.',
  'Tìm và lọc lớp': 'Find and filter classes',
  'Tìm theo mã lớp, tên, bộ môn, huấn luyện viên; lọc theo trạng thái.': 'Search by class code, name, discipline or trainer; filter by status.',
  'Chi tiết lớp': 'Class details',
  'Bấm vào một lớp để xem các buổi, đặt chỗ cho hội viên, đổi giờ hoặc hủy buổi.': 'Click a class to see its sessions, book members in, reschedule or cancel sessions.',
  // Tour: Hội viên
  'Hội viên': 'Members',
  'Hồ sơ hội viên, thẻ, gói đang dùng, gói sắp hết hạn.': 'Member profiles, cards, active plans, plans about to expire.',
  'Thêm hội viên': 'Add a member',
  'Nhập tên, số điện thoại, ngày sinh. Mỗi hội viên có mã thẻ để quét khi check-in.': 'Enter name, phone and date of birth. Each member gets a card code to scan at check-in.',
  'Gói sắp hết hạn': 'Plans about to expire',
  'Hội viên có gói sắp hết hạn hiện ở đây để gọi nhắc gia hạn.': 'Members whose plans are about to expire are listed here so you can remind them to renew.',
  'Tìm hội viên': 'Find a member',
  'Tìm theo tên, mã thẻ hoặc số điện thoại; lọc theo trạng thái.': 'Search by name, card code or phone; filter by status.',
  'Hồ sơ hội viên': 'Member profile',
  'Bấm vào một hội viên để bán / gia hạn gói, bảo lưu, chuyển nhượng, nâng gói, hẹn PT, xem lượt vào và công nợ.':
    'Click a member to sell / renew a plan, freeze, transfer, upgrade, book PT, and see visits and balance.',
  // Tour: Check-in
  'Check-in tại quầy': 'Front-desk check-in',
  'Check-in': 'Check-in',
  'Quét thẻ hoặc tìm hội viên, kiểm tra gói còn hiệu lực, ghi lượt vào.': 'Scan a card or search a member, check the plan is valid, record the visit.',
  'Quét thẻ hoặc tìm': 'Scan or search',
  'Quét mã thẻ hoặc gõ tên, số điện thoại rồi Enter. Phần mềm báo gói nào dùng được; gói hết hạn, hết lượt hoặc đang bảo lưu thì nêu lý do và cho bán / gia hạn ngay.':
    'Scan the card code or type a name or phone and press Enter. The app shows which plan can be used; if a plan has expired, run out of visits or is frozen it says why and lets you sell / renew on the spot.',
  'Lượt vào hôm nay': 'Today\'s visits',
  'Danh sách lượt vào trong ngày. Gói theo lượt chỉ trừ một lượt mỗi ngày; người có quyền có thể hủy lượt quét nhầm.':
    'Visits recorded today. Visit packs deduct at most one visit per day; authorised staff can void a mistaken scan.',
  // Tour: Lịch tập
  'Lịch tập và điểm danh': 'Schedule and attendance',
  'Lịch tập': 'Schedule',
  'Buổi lớp nhóm và buổi PT trong tuần, điểm danh lớp, xác nhận buổi PT.': 'Group class and PT sessions for the week, class attendance, PT confirmation.',
  'Chọn tuần': 'Pick a week',
  'Xem tuần trước, tuần sau hoặc quay về tuần này. Ngày hôm nay có viền màu.': 'See the previous or next week, or jump back to this week. Today is outlined.',
  'Lọc theo huấn luyện viên, phòng': 'Filter by trainer or room',
  'Xem lịch của một huấn luyện viên hoặc một phòng. Huấn luyện viên chỉ thấy lịch của mình.': 'See the schedule of one trainer or one room. Trainers only see their own.',
  'Điểm danh một buổi': 'Take attendance',
  'Bấm vào buổi lớp: đánh dấu hội viên có mặt / vắng. Buổi PT: xác nhận đã tập để trừ buổi của gói PT và tính tiền công.':
    'Click a class session to mark members present / absent. For PT, confirm the session to deduct it from the PT package and count trainer pay.',
  'Lịch trong tuần': 'This week',
  'Buổi xanh lá đã điểm danh, buổi màu chủ đạo chưa diễn ra, buổi đỏ đã hủy.': 'Green sessions are marked, accent-coloured ones are upcoming, red ones are cancelled.',
  // Tour: Thu tiền
  'Thu tiền và gia hạn': 'Payments and renewals',
  'Thu tiền': 'Payments',
  'Công nợ từng hội viên, phiếu thu / phiếu chi, xuất Excel.': 'Balance per member, receipts / refunds, Excel export.',
  'Công nợ, phiếu thu': 'Balances, receipts',
  'Công nợ: ai còn nợ bao nhiêu. Phiếu thu, phiếu chi: in lại, hủy có lý do.': 'Balances: who owes how much. Receipts and refunds: reprint, or void with a reason.',
  'Ai còn nợ': 'Who owes',
  'Tìm hội viên, xem tổng nợ. Bán / gia hạn gói và thu tiền ở hồ sơ hội viên hoặc ngay tại màn Check-in: tiền mặt, chuyển khoản VietQR hoặc thẻ, in phiếu 58/80 mm.':
    'Find a member and see the total owed. Sell / renew plans and take payment on the member profile or right at Check-in: cash, VietQR transfer or card, 58/80 mm receipts.',
  'Xuất Excel': 'Export to Excel',
  'Tải danh sách công nợ về máy để gọi nhắc hội viên hoặc gửi kế toán.': 'Download the balance list to call members or send to your accountant.',
  // Tour: Báo cáo
  'Báo cáo': 'Reports',
  'Thực thu, gói bán mới, gia hạn, lượt check-in, công nợ; in và xuất Excel.': 'Collections, new plans sold, renewals, check-ins, balances; print and export to Excel.',
  'Chọn kỳ báo cáo': 'Pick a period',
  'Hôm nay, tuần này, tháng này, tháng trước hoặc khoảng ngày tùy ý.': 'Today, this week, this month, last month or any date range.',
  'Số liệu chính': 'Key figures',
  'Đã thu, gói bán mới, tỷ lệ gia hạn, lượt check-in, công nợ. Bên dưới là thực thu theo ngày, sĩ số lớp và số buổi của huấn luyện viên.':
    'Collected, new plans sold, renewal rate, check-ins, balances. Below: daily collections, class attendance and trainers\' sessions.',
  'In và xuất Excel': 'Print and export',
  'In báo cáo hoặc tải file Excel để lưu trữ, gửi kế toán.': 'Print the report or download an Excel file to keep or send to your accountant.',
  'Có gì mới': "What's new",
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Đi lần lượt qua các màn chính, từ cài đặt phòng tập, gói tập, lớp nhóm, hội viên tới check-in, thu tiền và xem báo cáo.':
    'Goes through the main screens in order: gym settings, plans, group classes, members, check-in, payments and reports.',
  'Tổng quan': 'Overview',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
};

export default en;
