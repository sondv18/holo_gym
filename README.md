# HOLO Gym

Phần mềm quản lý **phòng gym, yoga, fitness**: hội viên, gói tập (theo thời hạn, theo số buổi, gói PT), thẻ / mã QR, check-in ở quầy chặn gói hết hạn / hết buổi và trừ lượt, bảo lưu, gia hạn, chuyển nhượng có phí, nâng gói tính chênh, lớp nhóm (yoga, zumba…) đặt chỗ có giới hạn, PT 1 kèm 1, tiền công HLV theo buổi và hoa hồng bán gói, bán kèm nước / thực phẩm bổ sung, tủ đồ, thu tiền, công nợ. Chạy trên máy Windows không cần mạng (máy khác trong phòng tập vào qua Wi-Fi) hoặc trên VPS gắn tên miền.

Thuộc bộ HOLO, dựng từ khuôn HOLO Center. Giấy phép: GPL-3.0-or-later.

## Cách phòng tập dùng

```
Gói tập → Hội viên → Bán gói → Thu tiền (đủ hoặc đặt cọc) → phát thẻ QR
Hội viên đến → Check-in: quét thẻ → kiểm gói → cho vào (trừ lượt lần đầu trong ngày)
Lớp nhóm: mở lớp → sinh lịch → đặt chỗ → HLV điểm danh · PT: hẹn buổi → HLV xác nhận
Cuối ngày kiểm két · cuối kỳ: tiền công HLV (buổi lớp, PT, hoa hồng) → chốt kỳ
```

Quy tắc nghiệp vụ (mã BR-xx, test đặt tên theo mã): [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1.0 (Giai đoạn 1): chi nhánh, phòng / khu tập, gói tập 3 loại; hội viên, mã thẻ / QR, chỉ số cơ thể (có đồng ý); bán gói, giảm giá có giới hạn, hoa hồng, gia hạn nối tiếp; check-in chống trừ trùng, hủy lượt nhầm, tùy chọn chặn khi nợ; bảo lưu, nâng gói, chuyển nhượng, hủy gói + hoàn; lớp nhóm (lịch tuần, bỏ ngày lễ, chặn trùng phòng / HLV / hội viên, đặt chỗ, hủy chỗ, điểm danh); PT (hẹn, xác nhận, hủy); phiếu thu / hoàn, VietQR, in phiếu, công nợ; bán kèm có tồn kho; tủ đồ có cọc; tiền công chốt theo buổi + hoa hồng, chốt kỳ; thu chi, kiểm két; báo cáo; nhật ký thao tác; 5 vai trò (chủ, quản lý, lễ tân, thu ngân, HLV) và phạm vi chi nhánh; xuất Excel; sao lưu; tiếng Việt / English; bản Windows và bản VPS.

## Dữ liệu mẫu

Chạy máy chủ (đã tạo tài khoản chủ), rồi:

```bash
GY_SEED_USER=<tên đăng nhập chủ> GY_SEED_PASS=<mật khẩu chủ> node scripts/seed-demo.mjs http://127.0.0.1:48160
```

Tạo chi nhánh, phòng, gói, HLV, hội viên, gói đã bán, lớp nhóm, buổi PT, mặt hàng, tủ đồ và vài lượt check-in qua API. Tài khoản nhân viên mẫu chỉ tạo khi đặt `GY_SEED_STAFF_PASS` (mật khẩu do người chạy chọn).

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48160 (tsx watch) + giao diện Vite :5180
pnpm typecheck && pnpm lint && pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
GY_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ phòng tập.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_gym/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `GY_DATA_DIR` | Thư mục dữ liệu (`gym.db`, `secret.key`, log) | `%LOCALAPPDATA%\GymHoloAI\data` hoặc `~/.local/share/GymHoloAI/data` |
| `GY_PORT` | Cổng | 48160 (chế độ máy tự tìm cổng trống) |
| `GY_WEB_DIR` | Thư mục giao diện đã build | — |
| `GY_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `GY_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `GY_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `GY_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `GY_HOST`, `GY_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `GY_SECURE_COOKIE`, `GY_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `GY_BACKUP_DIR`, `GY_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, bản dịch
tests           Test API bằng vitest
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Gym được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
