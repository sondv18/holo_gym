# HOLO Gym — ghi chú cho Claude

- Phần mềm quản lý **phòng gym, yoga, fitness**. Nghiệp vụ và mã quy tắc `BR-xx` ở `docs/02-dac-ta.md`; test đặt
  tên theo mã (`tests/gym.test.ts`).
- Khối lõi: **gói của hội viên** (`memberships`: bán / gia hạn, bảo lưu, chuyển nhượng, nâng gói, hủy —
  `app/memberships.ts`, hàm `blockReason` là luật hiệu lực gói), **check-in** (`checkins`, trừ một lượt / ngày —
  `app/checkins.ts`), **lớp nhóm** (`classes`, `class_sessions`, `class_bookings` — `app/classes.ts`), **PT**
  (`pt_sessions` — `app/pt.ts`), kiểm trùng phòng / HLV / hội viên dùng chung ở `app/slots.ts`, **tiền**
  (`fee_charges` phải thu, `fee_payments` thu / hoàn; công nợ = phải thu − thu + hoàn — `app/fees.ts`),
  **bán kèm** (`app/retail.ts`), **tủ đồ** (`app/lockers.ts`).
- Ngày nghiệp vụ lưu `day` (YYYY-MM-DD theo múi giờ phòng tập) + `start_min`/`end_min`; mốc thời gian khác lưu ms UTC.
- Dựng từ khuôn HOLO Center (`D:/ai_code/holo_center`) → khuôn gốc `D:/ai_code/content_holoai/docs/KHUON-DU-AN.md`.
  Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite + Tailwind 4),
  `packages/shared` (`@gym/shared`).
- Tên kỹ thuật `GymHoloAI`; tiền tố biến `GY_`; cổng 48160; localStorage `gy.`; cookie phiên `gysid`;
  repo `sondv18/holo_gym`.
- Node 26 portable trên máy dev: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"` (dùng `pnpm exec`, không `npx`).
- Trước khi commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- Giao diện tiếng Việt qua `t()`; câu mới phải có bản tiếng Anh: `node scripts/i18n.mjs missing thieu.json` rồi
  `node scripts/i18n.mjs merge thieu.json "Nhóm"`. Không bọc tiếng Việt trong dấu nháy kép trang trí; không
  font-weight 800 (dùng 700).
- Mọi route API trong `apps/server/src/http/routes.ts`; kiểm quyền `requirePerm` (`app/perm.ts`) theo
  `packages/shared/src/roles.ts`; phạm vi chi nhánh qua `app/scope.ts`.
- Web: `components/gym.tsx` gom hộp thoại dùng chung (bán gói, thao tác gói, PT, buổi lớp, phiếu thu), `useAct()`
  (chạy + báo + làm mới dữ liệu), `useCatalog()`.
- Tiền số nguyên đồng. Migration chỉ thêm mới. Máy chủ đọc `index.html` một lần lúc khởi động.
- Giấy phép & miễn trừ bắt buộc (MIEN-TRU-TRACH-NHIEM / DIEU-KHOAN-BO-SUNG / SECURITY + ô đồng ý ở Thiết lập
  lần đầu). Không nhúng khóa / mật khẩu mặc định vào mã.
- Dữ liệu mẫu để thử: `GY_SEED_USER=… GY_SEED_PASS=… node scripts/seed-demo.mjs <địa-chỉ>` (tạo qua API;
  máy chưa thiết lập thì tạo chủ với mật khẩu ngẫu nhiên, ghi vào `.devdata/tai-khoan-mau.txt`, không in ra).
