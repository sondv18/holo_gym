# 01 · Mô tả sản phẩm — HOLO Gym

**HOLO Gym** — phần mềm quản lý **phòng gym, yoga, fitness**: hồ sơ hội viên, bán gói tập (theo thời hạn,
theo số buổi, gói PT), phát thẻ / mã QR, **check-in ở quầy** kiểm tra gói còn hiệu lực và trừ lượt, bảo lưu,
gia hạn, chuyển nhượng, nâng gói, lịch **lớp nhóm** (yoga, zumba…) có giới hạn chỗ và đặt chỗ trước, lịch
**PT 1 kèm 1** chống trùng, tiền công huấn luyện viên theo buổi và hoa hồng bán gói, bán kèm nước / thực phẩm
bổ sung, cho thuê tủ đồ, thu tiền, công nợ, báo cáo.

Thuộc bộ sản phẩm HOLO (dựng từ khuôn HOLO Center → HOLO Salon → khuôn gốc HOLO Content): chạy **offline trên
một máy Windows** (máy khác trong phòng tập vào qua Wi‑Fi) hoặc **trên VPS** gắn tên miền; giao diện Việt /
Anh, sáng / tối; mã nguồn mở GPL‑3.0‑or‑later.

## Vấn đề
- Quầy lễ tân dò sổ / Excel để biết hội viên còn hạn, còn bao nhiêu buổi; dễ cho vào nhầm người hết gói,
  hoặc trừ hai lần khi hội viên ra vào trong ngày.
- Bảo lưu, gia hạn, chuyển nhượng, nâng gói tính tay: lùi hạn sai, phần chênh tính sai, khó truy ai đã duyệt.
- Lớp nhóm đông quá sức chứa phòng, hội viên đặt rồi không đến; lịch PT trùng HLV hoặc trùng phòng.
- Cuối tháng đếm lại buổi lớp, buổi PT, hoa hồng bán gói của từng HLV rất mất công.
- Nước uống, thực phẩm bổ sung, tủ đồ thu tiền rời rạc, không khớp két.

## Giải pháp — các khối nghiệp vụ
1. **Danh mục** — chi nhánh, phòng / khu tập (sức chứa), **gói tập** (theo thời hạn · theo số buổi · gói PT;
   số ngày, số buổi, giá, chi nhánh được vào, được đặt lớp nhóm, số ngày bảo lưu tối đa), nhân sự (HLV có đơn
   giá buổi lớp, buổi PT; ai bán gói có % hoa hồng).
2. **Hội viên & gói** — hồ sơ, người liên hệ khẩn cấp, mã thẻ / QR (đổi thẻ có lý do), bán gói (ngày kích
   hoạt, hạn tự tính, giảm giá có lý do, hoa hồng người bán), **gia hạn nối tiếp**, **bảo lưu** lùi hạn,
   **chuyển nhượng** có phí, **nâng gói** tính chênh lệch, hủy gói ghi có theo tỷ lệ hoàn.
3. **Check-in** — quét thẻ hoặc tìm tên / SĐT; kiểm tra gói (chưa kích hoạt, hết hạn, hết buổi, đang bảo lưu,
   sai chi nhánh, còn nợ) → cho vào hoặc chặn có lý do; lần đầu trong ngày trừ một lượt, vào lại không trừ;
   hủy lượt nhầm trả lại lượt.
4. **Lớp nhóm** — lịch tuần, sinh buổi tự động bỏ ngày lễ, **chặn trùng phòng / HLV / hội viên**; đặt chỗ
   trước có giới hạn chỗ, hủy chỗ trước giờ theo chính sách; HLV điểm danh có mặt / vắng, chốt tiền buổi.
5. **PT 1‑1** — hẹn buổi theo gói PT (còn buổi, không trùng), HLV xác nhận đã tập / vắng → trừ buổi, chốt
   tiền PT; hủy buổi không trừ.
6. **Tiền** — phải thu theo gói / tủ / phí chuyển nhượng, phiếu thu nhiều lần (cọc rồi thu nốt), phiếu hoàn,
   công nợ, VietQR; **bán kèm** tại quầy có tồn kho; **tủ đồ** thuê theo kỳ có cọc.
7. **Tiền công** — tiền buổi lớp + tiền PT + hoa hồng bán gói + lương cứng + thưởng − phạt − tạm ứng; chốt kỳ.

Cộng phần **kiểm soát chung** của bộ HOLO: phân quyền theo vai trò và chi nhánh; nhật ký người / thời điểm /
lý do khi sửa, hủy, giảm giá, bảo lưu, chuyển nhượng; chứng từ đã chốt chỉ điều chỉnh bằng chứng từ liên kết;
chống gửi trùng khi mất mạng (mã `clientKey`); tìm kiếm, lọc, xuất Excel; sao lưu; kiểm két cuối ngày.

## Người dùng
| Vai trò | Việc chính |
|---|---|
| Chủ phòng tập | Toàn quyền, chính sách, tài khoản, chốt kỳ lương, báo cáo |
| Quản lý | Gói, lớp, hội viên, hủy gói, hoàn tiền, giảm giá lớn, hủy chứng từ, báo cáo (theo chi nhánh nếu được gán) |
| Lễ tân / tư vấn | Check-in, hồ sơ hội viên, bán / gia hạn / bảo lưu / chuyển nhượng / nâng gói, đặt lớp, hẹn PT, thu tiền, bán kèm, tủ đồ |
| Kế toán / thu ngân | Check-in, thu tiền, công nợ, bán kèm, thu chi, kiểm két |
| Huấn luyện viên | Xem lịch lớp và PT của mình, điểm danh lớp, xác nhận buổi PT, xem tiền công của mình |

## Ngoài phạm vi bản 0.1
- Cổng / ứng dụng cho hội viên tự đặt lớp, tự xem gói — GĐ3.
- Cửa từ / máy quét vân tay, khuôn mặt kết nối trực tiếp — để sau (bản 0.1 dùng máy quét mã vạch / QR gõ như
  bàn phím vào ô check-in).
- Gửi nhắc hết hạn tự động qua Zalo / SMS / email — GĐ2 (bản 0.1 có danh sách gói sắp hết hạn).
- Hóa đơn điện tử, kết nối ngân hàng tự xác nhận chuyển khoản — để sau.
- Giáo án tập luyện, chế độ dinh dưỡng — ngoài phạm vi.
