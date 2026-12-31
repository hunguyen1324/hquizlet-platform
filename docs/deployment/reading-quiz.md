# Luyện đọc theo quiz cá nhân

Study xử lý cả API và lịch tạo bài. Đọc từ PostgreSQL nội bộ, không mở PostgreSQL cho VPS mới. Không cần Redis mới, GPU hay vector database.

## Kích hoạt

1. Dùng [NVIDIA Build](https://build.nvidia.com/qwen/qwen4-35b-a3b) và lấy khóa API cho `qwen/qwen4-35b-a3b`. Kiểm tra hạn mức tài khoản trước khi bật lịch.
2. Đặt READING_KEY_SECRET bằng 32 byte ngẫu nhiên mã hóa base64 trong môi trường Study. Sao lưu bí mật này riêng, thay đổi sẽ khiến khóa đã lưu không giải mã được. Mỗi người thêm khóa NVIDIA tại Luyện đọc hiểu. Dùng .env ở gốc dự án khi chạy local, /opt/hquizlet/.env trên App khi triển khai. Không thêm tiền tố VITE_ hoặc commit token.
3. Khi đã có bản build mới, chạy lệnh sau tại thư mục gốc local để nạp cấu hình. Nếu địa chỉ container thay đổi, làm mới proxy theo thứ tự từ Study đến Nginx.

```powershell
docker compose --env-file .env -f infra/docker/docker-compose.yml up -d --no-deps --force-recreate study gateway nginx
```

## Kiểm tra

- Mở quiz tự tạo. Gắn tag cho câu hỏi dạng đoạn văn, ví dụ N3 hoặc suy-luận. Các câu con dùng tag của đoạn. Chỉ quiz của chủ tài khoản và không bị ẩn mới được lấy làm ví dụ.
- Mở /readings và chọn bài gốc hoặc bài luyện riêng. Chọn tag, xem số lần sai trong 90 ngày, kiểm tra quyền sử dụng nội dung trước khi đồng ý. Chỉ dùng những đoạn được phép xử lý qua dịch vụ bên ngoài.
- Lệnh tạo gửi bài đọc đang chọn, tag, tối đa ba trích đoạn và câu hỏi mẫu, số lần sai, dạng câu và tối đa ba câu AI từng làm sai. Không gửi ID tài khoản, email đăng nhập hay đáp án của quiz mẫu. Văn bản tự nhập có thể chứa thông tin riêng tư. Không nhập thông tin nhạy cảm.
- Mỗi bộ gồm ba câu trắc nghiệm. Chỉ sau khi nộp mới nhận đáp án, giải thích và trích dẫn. Bộ đã tạo được dùng lại cho cùng người dùng, bài, phiên bản nội dung và tag. Lần nộp đầu tiên được lưu. Kiểm tra dẫn chứng tự động không bảo đảm đáp án luôn đúng.
- Bật lịch riêng cho RSS khi tài khoản nằm trong NETA_PRIVATE_READER_IDS và có quyền xử lý nội dung. Lịch chạy từ 07:00 giờ Việt Nam, quét 15 phút một lần và chọn bài mới nhất chưa tạo với tag đã đăng ký. Bài tạo tự động được đánh dấu trong danh sách. Không có bài phù hợp thì bỏ qua. Nếu thất bại có thể tạo thủ công. Muốn đổi tag tự động, tắt lịch rồi bật lại.
- Tối đa ba lượt gọi mỗi tài khoản và 30 lượt toàn hệ thống mỗi ngày, kể cả yêu cầu gửi đến nhà cung cấp bị lỗi. Đây là giới hạn ứng dụng, độc lập với hạn mức NVIDIA. Khi thiếu khóa vẫn luyện thứ tự câu được, kết quả của chế độ này chỉ nằm trên trình duyệt.

## Kiểm thử

```sh
go test ./services/study/internal/readingquiz ./services/study/internal/http ./services/gateway
```

Đặt READINGS_TEST_DSN trỏ đến PostgreSQL thử nghiệm để chạy thêm TestReadingQuizPostgres. Test dùng bảng tạm và HTTP transport mô phỏng, không gọi NVIDIA.

