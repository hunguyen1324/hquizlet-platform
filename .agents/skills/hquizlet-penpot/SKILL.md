---
name: hquizlet-penpot
description: Thiết kế, đánh giá UI/UX và cập nhật Penpot của HQuizlet theo tính năng, vai trò, màn hình và luồng web/mobile. Dùng khi người dùng yêu cầu làm tiếp thiết kế HQuizlet, tham khảo CodePen, hoặc đồng bộ thiết kế sang frontend.
---

# Làm tiếp HQuizlet

## Đích mặc định

Dùng http://localhost:9010, team 9974c212-19f7-8047-8009-2d18c391e30c, project HQuizlet Platform (9974c212-19f7-8047-8009-2d18c3a1a276), file HQuizlet v2 · Soft UI (CodePen Redesign) (c66179ad-bb09-80e3-8009-2e8b63a86850). Chỉ đổi đích hoặc tạo project/file mới khi người dùng yêu cầu rõ. Nếu không khớp ID và tên, dừng ghi, báo sai khác và tiếp tục bằng bản nháp local. Không chọn team đầu tiên. Không chạy seed-hquizlet hoặc seed-v2-redesign để cập nhật.

## Quy trình

1. Khi có .codegraph/, dùng codegraph_explore trước khi tìm và đọc code. Đối chiếu apps/web/src, API, packages/authz/{roles,actions}.go và policy thực tế theo tài nguyên. Tách tính năng đã có và đề xuất. Không suy quyền từ tên vai trò. Đọc docs/design/penpot/role-flows.md.
2. Đọc file live bằng RPC trong tools/penpot/neu-builder.mjs. Kiểm tra project, file, revn, vern, trang, board, layer, token, kích thước và thay đổi thủ công. Không ghi log mật khẩu, cookie hoặc gửi dữ liệu nội bộ đi tìm mẫu.
3. Trước khi vẽ, tìm ít nhất một UI tương đồng trên CodePen hoặc sản phẩm cùng tác vụ và một chuẩn liên quan. Ghi URL, điểm học được và điều chỉnh theo đối tượng. Nếu offline ghi rõ giới hạn. Dùng ui-ux-pro-max cho tra cứu và frontend-design cho bố cục khi có. Ưu tiên tính nhất quán với Soft UI hiện tại, nội dung tiếng Việt, tương phản và phân cấp rõ.
4. Lập luồng vào → hành động chính → phản hồi → bước kế. Kiểm tra tải, rỗng, lỗi, thử lại, mất quyền, dữ liệu dài, bàn phím, mobile và desktop. Chỉ thêm chuyển động khi giúp hiểu trạng thái. Nêu chỉ số kiểm chứng đề xuất thu hút người học.
5. Dùng PageBuilder tạo layer native. Cập nhật đúng ID bằng thay đổi nhỏ, giữ nội dung ngoài phạm vi. Chỉ thêm trang/board nếu thiếu, kiểm tra trùng trước khi ghi. Script role-boards.mjs mặc định dựng offline, --check đọc live, --apply chỉ dành cho lần bổ sung trang 06 ở revn 9. Các lần sau tạo diff mới cho layer đích. Đọc lại revision ngay trước khi ghi, dừng nếu có thay đổi đồng thời. Không xóa rồi tạo lại.
6. Đọc lại ID, số board, nội dung và trang cũ. Mở kiểm tra trực quan nếu có thể. Báo link trực tiếp, phần đã lưu, phần còn là đề xuất, kết quả kiểm tra và giới hạn. Chỉ sửa web khi yêu cầu bao gồm triển khai.
