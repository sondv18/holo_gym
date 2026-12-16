# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Gym

Tiền lưu **số nguyên đồng**. Mốc thời gian (tạo, sửa, hủy, check-in) lưu **mili-giây UTC**. Ngày nghiệp vụ
(kích hoạt, hết hạn, buổi lớp, buổi PT) lưu `YYYY-MM-DD` theo múi giờ phòng tập; giờ buổi lưu **phút trong
ngày** (`start_min`, `end_min`), so trùng trên hai giá trị này. Mỗi quy tắc có mã `BR-xx`; test trong
`tests/gym.test.ts` đặt tên theo mã.

## 1. Quy trình
```
Khách hỏi thông tin (hội viên tiềm năng) → tư vấn → bán gói (ngày kích hoạt, giảm giá có lý do, người bán)
  → lập khoản phải thu → thu tiền (đủ hoặc đặt cọc rồi thu nốt) → phát thẻ / mã QR
  → mỗi lần đến: quét thẻ ở quầy → kiểm gói → cho vào (trừ lượt lần đầu trong ngày) hoặc chặn có lý do
  → đặt chỗ lớp nhóm / hẹn PT → HLV điểm danh lớp, xác nhận buổi PT
  → bận: bảo lưu · gần hết: gia hạn nối tiếp · đổi gói: nâng gói · nhượng lại: chuyển nhượng · nghỉ: hủy gói + hoàn
  → cuối ngày: kiểm két · cuối kỳ: tiền công HLV (buổi lớp, buổi PT, hoa hồng), chốt kỳ, báo cáo
```

## 2. Danh mục
- **Chi nhánh** `branches`: tên, địa chỉ, đang dùng (tạo sẵn một chi nhánh khi thiết lập).
- **Phòng / khu tập** `rooms`: chi nhánh, tên, sức chứa, đang dùng.
- **Gói tập** `plans`: mã, tên, **loại** `kind` (`time` theo thời hạn · `visits` theo số buổi · `pt` gói PT),
  **số ngày**, **số buổi** (gói buổi / PT), **giá**, **chi nhánh được vào** (trống = mọi chi nhánh), **được đặt
  lớp nhóm**, **bảo lưu tối đa** (ngày), mô tả, đang bán.
- **Nhân sự** `staff`: tên, SĐT, tài khoản gắn kèm, **là HLV**, **đơn giá buổi lớp** `class_rate`, **đơn giá
  buổi PT** `pt_rate`, **% hoa hồng bán gói** `sale_percent`, lương cứng có lịch sử.

| Mã | Quy tắc |
|---|---|
| BR-01 | Gói theo thời hạn không có số buổi; gói buổi và gói PT bắt buộc số buổi > 0. Thời hạn ≥ 1 ngày. |

## 3. Hội viên & gói
- **Hội viên** `members`: mã `HVnnnnn`, họ tên, giới tính, ngày sinh, SĐT, email, người / SĐT liên hệ khẩn cấp,
  chi nhánh, nguồn biết đến, **đồng ý ghi chỉ số cơ thể**, trạng thái (tiềm năng · đang tập · ngừng tập), ghi chú.
  **Mã thẻ** `card_code` (mặc định = mã hội viên, in thành QR trên hồ sơ). Tìm không dấu theo tên, mã, SĐT, mã thẻ.
- **Gói của hội viên** `memberships`: chụp lại tên gói, loại, giá, số buổi, chi nhánh, quyền lớp nhóm, bảo lưu
  tối đa lúc bán; ngày kích hoạt, ngày hết hạn, người bán, PT phụ trách, hoa hồng; liên kết gói nguồn / gói đích
  khi chuyển nhượng, nâng gói. **Trạng thái hiển thị** suy ra theo ngày: chưa kích hoạt · đang hiệu lực · đang bảo
  lưu · hết buổi · hết hạn · đã chuyển nhượng · đã nâng gói · đã hủy.

| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-02 | Bán gói | Hạn = ngày kích hoạt + số ngày − 1; ngày kích hoạt không trước hôm nay, không quá 1 năm. Lập khoản phải thu tiền gói. Hội viên tiềm năng thành **đang tập**. |
| BR-03 | Gửi trùng (mất mạng, bấm hai lần) | Bán gói, phiếu thu, phiếu hoàn, check-in, đặt chỗ, hẹn PT, bán kèm, thuê tủ đều mang `clientKey`; cùng mã trả lại kết quả cũ, không tạo lần hai. |
| BR-04 | Giảm giá | Bắt buộc lý do; không vượt số tiền. Lễ tân / thu ngân giảm quá `maxDiscountPercent` bị chặn, quản lý / chủ không giới hạn. |
| BR-05 | Hoa hồng | Hoa hồng = thành tiền × % của người bán, **chốt lúc bán**; vào bảng tiền công kỳ chứa ngày bán. Gói bị hủy không tính hoa hồng. |
| BR-06 | Đổi thẻ | Bắt buộc lý do; mã mới không trùng hội viên khác; mã cũ hết dùng ngay. |
| BR-12 | Gia hạn | Bán gói mới với ngày kích hoạt nối tiếp ngày hết hạn của gói đang dùng; gói mới **chưa kích hoạt** đến lúc đó. Báo cáo tính tỷ lệ gia hạn. |
| BR-11 | Bảo lưu | Bắt buộc lý do; không lùi ngày; tổng ngày bảo lưu ≤ mức của gói; không trùng khoảng cũ; không được có buổi PT đã hẹn trong khoảng. Hạn gói lùi thêm đúng số ngày; check-in bị chặn trong khoảng đó. **Tập lại sớm**: trả số ngày chưa dùng, hạn rút lại tương ứng. |
| BR-13 | Nâng gói | Chỉ gói đang hiệu lực / chưa kích hoạt; gói mới khác gói cũ, giá ≥ **giá trị còn lại** của gói cũ. Ghi có giá trị còn lại, lập phải thu giá gói mới → khách trả phần chênh. Gói mới bắt đầu hôm nay (hoặc ngày kích hoạt của gói cũ nếu chưa kích hoạt), đủ số ngày và số buổi của gói mới; gói cũ thành **đã nâng gói**. |
| BR-14 | Chuyển nhượng | Bắt buộc lý do; người nhận khác người giữ; không còn buổi PT đã hẹn. Người nhận nhận gói mới giữ **nguyên hạn và số buổi còn lại**; phí chuyển nhượng (gợi ý theo chính sách) ghi vào công nợ của người trả (người nhượng hoặc người nhận). Gói cũ thành **đã chuyển nhượng**, người nhượng không vào bằng gói đó nữa. |
| BR-15 | Hủy gói | Quyền `membership.cancel` + lý do. Ghi có **giá trị còn lại × tỷ lệ hoàn** (chính sách, quản lý chỉnh được từng lần); hủy chỗ lớp, buổi PT tương lai. Tiền dư chi ra bằng phiếu hoàn (BR-27). |
| BR-38 | Chỉ số cơ thể | Cân nặng, % mỡ, cơ, vòng eo theo ngày: **chỉ ghi khi hội viên đồng ý** (tự nguyện); xóa được. |

**Giá trị còn lại** (BR-13, BR-15): gói thời hạn = thành tiền × ngày còn lại / tổng ngày; gói buổi / PT =
thành tiền × buổi còn lại / tổng buổi; chưa kích hoạt = toàn bộ.

## 4. Check-in tại quầy
Màn **Check-in**: ô nhập nhận máy quét mã vạch / QR (gõ như bàn phím + Enter) hoặc tên / SĐT. Mã thẻ / mã hội
viên khớp đúng → ra một người; có đúng một gói dùng được thì cho vào luôn. Màn hình hiện gói dùng được, gói bị
chặn kèm lý do, công nợ, số lần vào hôm nay, danh sách lượt vào trong ngày.

| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-07 | Kiểm gói | Chặn khi: chưa có gói, gói chưa kích hoạt, hết hạn, đang bảo lưu, hết buổi, không được vào chi nhánh này, gói đã kết thúc. Lần bị chặn ghi nhật ký `checkin.denied` kèm lý do. |
| BR-08 | Trừ lượt | Chọn gói theo thứ tự: gói đã vào hôm nay → gói thời hạn → gói PT → gói buổi sắp hết hạn nhất (lễ tân chọn gói khác được). Gói buổi trừ **một lượt cho lần vào đầu tiên trong ngày**; vào lại trong ngày không trừ (chỉ mục duy nhất `(membership_id, day)` khi có trừ). |
| BR-09 | Hủy lượt nhầm | Quyền `checkin.void` (quản lý) + lý do; lượt đã trừ trả lại gói. |
| BR-10 | Còn nợ | Chính sách `blockDebtCheckin` bật: hội viên còn nợ không vào được (người có quyền giảm giá vượt mức vẫn cho vào); tắt: chỉ cảnh báo. |
| BR-37 | Nhắc hết hạn | Danh sách gói còn hiệu lực hết hạn trong `expiryRemindDays` ngày hoặc còn ≤ 2 buổi, chưa có gói nối tiếp cùng loại (màn Hội viên). |

## 5. Lớp nhóm
- **Lớp** `classes`: mã, tên, bộ môn (yoga, zumba…), chi nhánh, phòng, HLV, **số chỗ mỗi buổi**, ngày bắt đầu /
  kết thúc, phút mỗi buổi, **mẫu lịch tuần** (thứ + giờ), tiền HLV mỗi buổi riêng (trống = đơn giá HLV),
  trạng thái (đang mở · đã kết thúc · đã hủy).
- **Buổi lớp** `class_sessions`: ngày, giờ, phòng, HLV, trạng thái (chưa dạy · đã dạy · đã hủy), tiền HLV chốt.
  Đổi lịch lưu lịch sử `session_changes`.
- **Đặt chỗ** `class_bookings`: buổi, hội viên, gói dùng, trạng thái (đã đặt · đã hủy · có mặt · vắng không báo).

| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-16 | Sinh lịch, chống trùng | Sinh buổi theo mẫu tuần từ ngày bắt đầu (không trước hôm nay) đến ngày kết thúc, **bỏ ngày lễ**, bỏ buổi đã có. Mọi buổi lớp và buổi PT dùng chung kiểm trùng: **cùng phòng**, **cùng HLV**, **cùng hội viên** giao nhau về giờ → `409` nêu buổi trùng. Đổi lịch cũng kiểm trùng, bắt buộc lý do. |
| BR-17 | Đặt chỗ | Cần gói dùng được vào ngày lớp và cho phép lớp nhóm (gói PT không đặt lớp); buổi chưa bắt đầu, không quá `bookAheadDays` ngày; còn chỗ; không đặt trùng buổi; không trùng lịch khác của hội viên. |
| BR-18 | Hủy chỗ | Trước giờ lớp ít nhất `cancelBeforeMinutes` phút: lễ tân hủy được, không trừ lượt. Muộn hơn: chỉ quản lý, bắt buộc lý do. |
| BR-19 | Điểm danh lớp | HLV của buổi (hoặc người quản lý lớp) đánh dấu có mặt / vắng không báo từng chỗ đặt, từ ngày lớp trở đi. Buổi thành **đã dạy**, **chốt tiền HLV** (đơn giá lớp hoặc HLV lúc đó). Vắng không báo trừ một lượt gói buổi nếu chính sách `noShowCountsVisit` bật. |
| BR-20 | Hủy buổi lớp | Bắt buộc lý do; mọi chỗ đã đặt tự hủy, không trừ lượt. Hủy lớp = hủy mọi buổi chưa dạy. |

## 6. PT 1 kèm 1
`pt_sessions`: gói PT, hội viên, HLV, phòng (không bắt buộc), ngày, giờ, trạng thái (đã hẹn · đã tập · vắng
không báo · đã hủy), có trừ buổi không, tiền PT chốt, ghi chú.

| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-21 | Hẹn PT | Chỉ với gói PT dùng được vào ngày đó; không hẹn lùi ngày; **còn buổi** (đã dùng + đã hẹn < tổng); chọn HLV; kiểm trùng HLV / phòng / hội viên (BR-16). |
| BR-22 | Xác nhận | Từ ngày tập trở đi, HLV của buổi (hoặc quản lý). **Đã tập**: trừ buổi, chốt tiền PT theo đơn giá HLV. **Vắng không báo**: trừ buổi nếu `ptNoShowCounts` bật, không tính tiền PT. |
| BR-23 | Hủy buổi PT | Lễ tân / quản lý, bắt buộc lý do; không trừ buổi. HLV không tự hủy lịch. |

## 7. Thu tiền & công nợ
- **Khoản phải thu** `fee_charges` gắn hội viên (và gói nếu có): tiền gói, nâng gói, phí chuyển nhượng, thuê tủ,
  cọc tủ, điều chỉnh, ghi có (số âm: giá trị gói cũ khi nâng, hoàn khi hủy, trả cọc).
- **Phiếu** `fee_payments`: phiếu thu / phiếu hoàn, hình thức tiền mặt · chuyển khoản (VietQR) · thẻ; in khổ 80/58 mm.
- **Công nợ = phải thu − đã thu + đã hoàn**; dương = còn nợ, âm = đang dư.

| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-24, BR-25 | Thu tiền | Phiếu thu bất kỳ số tiền: thu đủ, đặt cọc rồi thu nốt, thu nhiều lần; thu vượt nợ thành tiền dư. |
| BR-26 | Hủy phiếu | Phiếu không sửa; hủy cần quyền `fee.void` + lý do, chỉ khi ngày đó **chưa kiểm két**; đã kiểm két thì điều chỉnh bằng phiếu hoàn / khoản điều chỉnh. |
| BR-27 | Hoàn tiền | Chỉ khi hội viên đang dư; không vượt số dư; bắt buộc lý do. |
| BR-28 | Hủy / điều chỉnh khoản phải thu | Quyền `fee.void` + lý do; điều chỉnh là khoản mới (dương thu thêm, âm giảm nợ). |

## 8. Bán kèm & tủ đồ
| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-29 | Bán kèm | Mặt hàng (nước uống, thực phẩm bổ sung, phụ kiện, khác) có giá và tồn kho. Phiếu bán trả ngay (mã `BHyyMMddnnn`), gắn hội viên không bắt buộc, giảm giá theo BR-04; **thiếu tồn thì chặn**; trừ tồn; tiền vào sổ quỹ theo hình thức. Hủy phiếu: lý do, quyền hủy, ngày chưa kiểm két; trả lại tồn. |
| BR-30 | Tồn kho | Nhập hàng (số dương) tự do; điều chỉnh giảm (số âm) **bắt buộc lý do**, không giảm quá tồn. |
| BR-31 | Tủ đồ | Tủ theo chi nhánh, một tủ một lượt thuê đang hiệu lực (thuê trùng bị chặn). Thuê: từ – đến ngày, tiền thuê + cọc ghi vào công nợ hội viên. Trả tủ: cọc ghi có lại; **giữ cọc** (mất chìa, hư hỏng) bắt buộc lý do. |

## 9. Tiền công
**Còn nhận = tiền buổi lớp + tiền PT + hoa hồng + lương cứng + thưởng − phạt − tạm ứng.** Tiền buổi lớp chốt
khi điểm danh (BR-19), tiền PT chốt khi xác nhận (BR-22), hoa hồng chốt lúc bán (BR-05); đổi đơn giá chỉ ảnh
hưởng buổi sau. Lương cứng theo tháng chia theo ngày của kỳ.

| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-32 | Kỳ đã chốt | Chủ chốt kỳ; trong kỳ đã chốt không điểm danh lớp, không xác nhận / hủy buổi PT, không thêm khoản tiền công. Mở chốt cần lý do. |

## 10. Phân quyền & chi nhánh

| Quyền | Chủ | Quản lý | Lễ tân | Thu ngân | HLV |
|---|---|---|---|---|---|
| Check-in (`checkin`) / hủy lượt (`checkin.void`) | ✓ / ✓ | ✓ / ✓ | ✓ / | ✓ / | |
| Hội viên xem / sửa (`member.view`, `member.manage`) | ✓ | ✓ | ✓ / ✓ | xem | |
| Bán gói (`membership.sell`), bảo lưu / chuyển / nâng (`membership.manage`) | ✓ | ✓ | ✓ | | |
| Hủy gói (`membership.cancel`) | ✓ | ✓ | | | |
| Lịch (`schedule.view`), lịch mọi người (`schedule.view_all`) | ✓ | ✓ | ✓ | ✓ | của mình |
| Lớp nhóm (`class.manage`), điểm danh lớp (`class.mark`) | ✓ | ✓ | | | lớp của mình |
| Đặt chỗ (`booking.manage`), hẹn PT (`pt.manage`), xác nhận PT (`pt.confirm`) | ✓ | ✓ | đặt chỗ, hẹn | | xác nhận buổi mình |
| Thu tiền (`fee.view`, `fee.collect`) | ✓ | ✓ | ✓ | ✓ | |
| Giảm giá vượt mức, hủy chứng từ, hoàn tiền | ✓ | ✓ | | | |
| Bán kèm (`shop.sell`) / tồn kho (`stock.manage`) / tủ đồ (`locker.manage`) | ✓ | ✓ | ✓ / / ✓ | ✓ / / | |
| Thu chi, kiểm két (`cash.manage`) | ✓ | ✓ | | ✓ | |
| Danh mục, báo cáo, nhật ký | ✓ | ✓ | | | |
| Tiền công mọi người / chốt kỳ | ✓ / ✓ | ✓ / | | | của mình |
| Cài đặt, tài khoản, sao lưu | ✓ | | | | |

| Mã | Tình huống | Xử lý |
|---|---|---|
| BR-33 | HLV | Chỉ thấy, điểm danh, xác nhận buổi lớp / PT của mình (`403` với buổi khác). |
| BR-34 | Tài khoản gắn chi nhánh | Chỉ thấy / thao tác hội viên, lớp, phòng, tủ, check-in của chi nhánh đó; không gắn chi nhánh thấy tất cả. |
| BR-35 | Nhật ký | Sửa, hủy, giảm giá, bảo lưu, chuyển nhượng, nâng gói, hủy gói, đổi thẻ, đổi lịch, hoàn, mở chốt, check-in bị chặn: ghi `audit_log` người, thời điểm, lý do, giá trị cũ / mới. |

## 11. Quỹ, đối soát, sao lưu, xuất Excel
| Mã | Quy tắc |
|---|---|
| BR-36 | Sổ quỹ ngày: tồn đầu (lần kiểm két gần nhất) + thu tiền mặt (đã trừ hoàn) + bán kèm tiền mặt + thu khác − chi = tồn dự kiến. **Kiểm két** ghi số đếm được, chênh lệch, ghi chú; ngày đã kiểm khóa hủy phiếu thu / phiếu bán. Chuyển khoản, thẻ hiện riêng để đối chiếu sao kê. |

Xuất Excel: danh sách hội viên, công nợ, báo cáo kỳ, bảng tiền công. Sao lưu tự động hằng ngày, trước nâng cấp,
khi thoát; chủ bấm **Sao lưu ngay** (file `gym-*.db`).

## 12. Báo cáo (theo khoảng ngày)
Hội viên đang tập (có gói hiệu lực ngày cuối kỳ), hội viên mới, gói bán ra, nâng gói, chuyển nhượng, bảo lưu,
lượt check-in (tổng / có trừ / số hội viên), **tỷ lệ gia hạn** (gói hết hạn trong kỳ đã có gói mới), doanh thu
theo gói, thực thu theo hình thức (gồm bán kèm), thực thu theo ngày, bán kèm chạy nhất, công nợ hiện tại,
**công suất lớp nhóm** (đặt / sức chứa, có mặt, vắng), buổi lớp / buổi PT / tiền công / hoa hồng theo HLV, thu chi.

## 13. Dữ liệu (tóm tắt bảng)
`branches`, `rooms`, `plans`, `staff`, `staff_salaries`, `members`, `body_metrics`, `memberships`,
`membership_freezes`, `checkins`, `classes`, `class_sessions`, `session_changes`, `class_bookings`,
`pt_sessions`, `fee_charges`, `fee_payments`, `products`, `stock_moves`, `retail_sales`, `retail_items`,
`lockers`, `locker_rentals`, `cash_entries`, `cash_counts`, `payroll_items`, `payroll_periods`, `users`
(+ `branch_id`), `sessions`, `settings`, `audit_log`. Migration chỉ thêm mới.

## 14. Cài đặt chính sách (`policy`)
`maxDiscountPercent` (10), `refundPercent` (tỷ lệ hoàn khi hủy gói, 0), `transferFee` (phí chuyển nhượng gợi ý,
200.000), `blockDebtCheckin` (tắt), `bookAheadDays` (7), `cancelBeforeMinutes` (60), `noShowCountsVisit` (tắt),
`ptNoShowCounts` (bật), `expiryRemindDays` (7), `holidays` (ngày nghỉ lễ bỏ qua khi sinh lịch lớp).
