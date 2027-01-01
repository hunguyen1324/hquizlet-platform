# HQuizlet · Đặc tả tương tác cho trang 06

[Mở Penpot local](http://localhost:9010/#/workspace?team-id=9974c212-19f7-8047-8009-2d18c391e30c&file-id=c66179ad-bb09-80e3-8009-2e8b63a86850&page-id=32b22612-f0a7-482a-82ad-b549a31a2b20)

12 khung 390 × 844 bổ sung cho desktop trang 01–05. Số liệu và tên là ví dụ. Các luồng dưới đây là đề xuất từ nhóm chức năng trong packages/authz/actions.go. Kiểm tra policy và API ở đúng phạm vi trước khi triển khai. Khi đổi tổ chức hoặc lớp, xóa dữ liệu cũ trên giao diện và tải lại quyền.

| Khung và vai trò | Hành động và kết quả mong đợi | Trạng thái đặc biệt |
|---|---|---|
| 01 Student | Từ trang chủ tiếp tục đúng thẻ đến hạn, cập nhật số thẻ sau khi lưu | Hết thẻ thì hiện lần ôn tiếp theo và đường vào thư viện |
| 02 ClassStudent | Vào bài lớp, học tiếp hoặc mở video rồi quay lại đúng bài | Bài đã gỡ thì trở về danh sách lớp |
| 03 OrgStudent | Chọn lớp đã tham gia trong tổ chức đang xem | Chưa có lớp thì hướng dẫn lấy mã từ giáo viên |
| 04 Teacher | Chọn nhập bảng tính hoặc soạn tay, kiểm tra từng dòng trước khi lưu | Ghi số dòng lỗi, giữ nội dung hợp lệ để sửa tiếp |
| 05 ClassTeacher | Xem lớp, học phần và số người nhận trước khi giao | Nếu đã giao thì mở bài hiện có, chặn gửi lặp |
| 06 ClassOwner | Quản lý lời mời, chọn thành viên để xem vai trò | Trước khi đổi mã, cảnh báo mã cũ mất hiệu lực |
| 07 OrgTeacher | Chọn nhóm có học viên chưa bắt đầu, xem tiến độ trong lớp được phép | Thiếu dữ liệu hiển thị “Chưa có báo cáo”, tránh quy thành 0 |
| 08 OrgAdmin | Nhập email, chọn vai trò, xác nhận tổ chức và gửi | Lời mời trùng thì hiện trạng thái hiện tại |
| 09 PlatformSupport | Tra cứu hồ sơ được phép, che email mặc định | Không có quyền thì ẩn chi tiết, không cung cấp thao tác cộng ví |
| 10 PlatformAdmin | So sánh quyền trước và sau, xác nhận riêng rồi tải lại phân quyền | Nếu quyền vừa đổi từ phiên khác, yêu cầu xem lại |
| 11 Student | Sau phiên ôn, chọn luyện lại riêng các thẻ chưa nhớ | Khi nhớ hết, cho phép kết thúc ngay |
| 12 ClassTeacher | Kiểm tra số người và mã phòng trước khi bắt đầu | Mất kết nối thì ngừng cập nhật số đếm và cho kết nối lại |

## Mở rộng từ desktop

- Đăng nhập và đăng ký dùng một form mỗi lần trên điện thoại. [CodePen của Florin Pop](https://codepen.io/FlorinPop17/pen/vPKWjd) gợi ý cách chuyển giữa hai tác vụ. Bỏ chuyển động trượt cả khối trên màn hình hẹp.
- Thư viện và thư mục giữ truy vấn khi quay về từ học phần. Dùng [mẫu tabs của WAI](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) cho các bảng cùng ngữ cảnh, hỗ trợ phím mũi tên và focus rõ.
- Phiên thi hiển thị tình trạng lưu từng câu và danh sách câu bỏ trống trước khi nộp. Ví hiển thị mã giao dịch và trạng thái chờ xác nhận, tránh tạo yêu cầu trùng.
- Trên desktop, đặt danh sách bên trái và chi tiết bên phải cho quản lý lớp và IAM. Với ôn tập giữ thẻ ở giữa, giới hạn chiều rộng để dễ đọc.

## Kiểm chứng trước khi triển khai

Thử CTA tiếp tục ôn trên trang chủ. So sánh tỷ lệ mở trang → trả lời thẻ đầu, hoàn thành phiên và quay lại sau 7 ngày. Theo dõi cả tỷ lệ bỏ dở. Không gây áp lực bằng đếm ngược hoặc mất chuỗi. Với giáo viên đo thời gian giao bài và số lần giao nhầm lớp.

Theo [hướng dẫn hiệu ứng web.dev](https://web.dev/articles/animations-guide), chỉ dùng transform và opacity cho phản hồi. Thanh tiến độ scaleX từ bên trái trong 160 ms sau khi lưu thành công. Tắt transition với prefers-reduced-motion. Tránh animate bóng, blur và kích thước. Kiểm tra DevTools trên máy yếu, bàn phím, zoom 200%, chiều rộng 320 px, tương phản chữ thường 4.5:1 và vùng chạm 44 px. Hiệu ứng là đặc tả cho web, khung Penpot là tĩnh.
