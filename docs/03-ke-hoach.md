# 03 · Kế hoạch xây dựng — HOLO Gym

Nguyên tắc:
- **Dựng từ khuôn HOLO Center** (`D:/ai_code/holo_center`, khuôn nhóm giáo dục): giữ đăng nhập, phân quyền theo
  vai trò + chi nhánh, i18n, sáng / tối & màu, launcher Windows, bộ cài, Docker, CI, nhân sự, lương cứng, thưởng /
  phạt / tạm ứng, chốt kỳ, thu chi, kiểm két, phiếu thu / hoàn, công nợ, lớp & lịch chống trùng; đổi học viên →
  **hội viên**, khóa học → **gói tập**, lớp → **lớp nhóm** có đặt chỗ; thêm **check-in**, **PT**, **bán kèm**,
  **tủ đồ**.
- Quy tắc nghiệp vụ theo mã `BR-xx` trong `02-dac-ta.md`; test đặt tên theo mã (`tests/gym.test.ts`).
- Giấy phép & miễn trừ bắt buộc: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý ở
  Thiết lập lần đầu.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Gym |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `GymHoloAI` |
| Cookie phiên | `gysid` |
| Repo | `sondv18/holo_gym` (thư mục máy `D:/ai_code/holo_gym`) — chưa tạo |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\GymHoloAI\data`, file `gym.db` |
| Tiền tố biến môi trường | `GY_` (`GY_DATA_DIR`, `GY_WEB_DIR`, `GY_PORT`, `GY_MODE`, `GY_ALLOW_LAN`, `GY_PUBLIC_HOSTS`…) |
| Khóa localStorage | `gy.` (`gy.lang`, `gy.mode`, `gy.accent`, `gy.menu`, `gy.nav`) |
| Gói | `@gym/shared`, `@gym/web`, `@gym/server` |
| Cổng mặc định | 48160 |
| Ảnh Docker | `ghcr.io/sondv18/holo_gym` |

> Đã phát hành thì **không đổi tên kỹ thuật**. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung ✅
- Sao chép holo_center (bỏ `node_modules`, `release`, `.git`, `.devdata`) → đổi tên theo bảng, cookie `gysid`,
  phiên bản 0.1.0 cả 4 `package.json`; biểu tượng quả tạ màu cam (favicon, màn đăng nhập, `launcher/assets/app.ico`).
- Bỏ lõi giáo dục (khóa học, ghi danh, điểm danh, học bù, học phí tháng, kiểm tra đầu vào) và ~500 câu dịch
  không dùng; dựng lại migration `0002_gym_core`.
- Menu: Tổng quan, Check-in, Hội viên, Lịch tập, Lớp nhóm, Thu tiền, Bán kèm, Tủ đồ, Gói tập & phòng, Nhân sự,
  Thu chi, Tiền công, Nhật ký, Cài đặt.
- Vai trò owner / manager / frontdesk / cashier / trainer; bảng quyền mục 10.

**Xong khi:** typecheck, lint, test, build qua; chạy được; đăng nhập được.

## Giai đoạn 1 — MVP phòng tập → bản 0.1 ✅
| STT | Phần | Quy tắc |
|---|---|---|
| 1 | Chi nhánh, phòng / khu tập, gói tập 3 loại, nhân sự (đơn giá lớp, PT, % hoa hồng) | BR-01 |
| 2 | Hội viên, mã thẻ / QR, đổi thẻ, tìm không dấu, chỉ số cơ thể có đồng ý | BR-06, BR-38 |
| 3 | Bán gói, giảm giá có mức, hoa hồng, chống gửi trùng, gia hạn nối tiếp | BR-02..05, BR-12 |
| 4 | Check-in quầy: kiểm gói, trừ lượt một lần / ngày, hủy lượt, chặn khi nợ | BR-07..10 |
| 5 | Bảo lưu / tập lại, nâng gói, chuyển nhượng có phí, hủy gói + hoàn | BR-11, BR-13..15 |
| 6 | Lớp nhóm: lịch tuần, sinh buổi, chống trùng phòng / HLV / hội viên, đặt chỗ, hủy chỗ, điểm danh, hủy buổi | BR-16..20 |
| 7 | PT 1‑1: hẹn, xác nhận, hủy | BR-21..23 |
| 8 | Phiếu thu nhiều lần, hủy phiếu, hoàn tiền, điều chỉnh công nợ | BR-24..28 |
| 9 | Bán kèm có tồn kho, tủ đồ có cọc | BR-29..31 |
| 10 | Tiền công (buổi lớp, PT, hoa hồng), chốt kỳ; HLV chỉ thấy của mình; chi nhánh; nhật ký | BR-32..35 |
| 11 | Sổ quỹ + kiểm két, nhắc hết hạn, báo cáo, xuất Excel, sao lưu | BR-36, BR-37 |

**Xong khi:** một tháng của phòng tập chạy trọn trên dữ liệu mẫu (`scripts/seed-demo.mjs`): bán gói, thu tiền,
check-in, bảo lưu, gia hạn, nâng gói, chuyển nhượng, lớp nhóm, PT, bán kèm, tủ đồ, tiền công, kiểm két; test
theo mã BR qua.

## Giai đoạn 2 — Mở rộng → bản 0.2
1. Nhắc hết hạn / sinh nhật qua Zalo / SMS / email (mẫu tin, lịch sử gửi).
2. In thẻ hội viên (QR) khổ thẻ nhựa; chụp ảnh hội viên để lễ tân đối chiếu khi check-in.
3. Danh sách chờ khi lớp đầy, tự đôn người chờ khi có người hủy.
4. Lịch tuần dạng lưới theo phòng / HLV, kéo thả đổi lịch; lịch làm việc HLV.
5. Gói gia đình / nhóm (nhiều người dùng chung lượt), mã ưu đãi, combo PT + gói tập.
6. Bán kèm: nhập hàng có giá vốn, báo cáo lãi gộp, kiểm kho định kỳ.

## Giai đoạn 3 — Hoàn thiện & phát hành → 1.0
- Cổng hội viên (bản VPS): xem gói, tự đặt lớp, tự hủy chỗ, xem lịch sử tập.
- Kết nối cửa từ / đầu đọc thẻ; hướng dẫn nhanh; dữ liệu mẫu + nút xóa; kiểm thử ở phòng tập thật; phát hành `v1.0.0`.

## Ghi chú kỹ thuật
- Đổi tên cookie phiên (`SESSION_COOKIE` trong `apps/server/src/http/app.ts`, ở đây là `gysid`) khi nhân bản.
  Cookie không phân biệt cổng: hai sản phẩm HOLO cùng chạy trên `127.0.0.1` mà trùng tên cookie sẽ đăng xuất lẫn nhau.
- Kiểm trùng lịch dùng chung cho buổi lớp và buổi PT ở `apps/server/src/app/slots.ts`.
