# TinyASR cho worker HQuizlet

Thay đổi trên từng máy **worker**, không đặt biến của worker vào `.env` của web. Coordinator và API Study vẫn nhận `vi`, `ja`, `en`, `auto` và trả SRT. Với `auto`, TinyLID chọn một trong ba ngôn ngữ cho cả tệp từ tối đa 60 giây đầu sau khoảng lặng. Chọn `ja` cho bài nghe tiếng Nhật nếu đoạn mở đầu dùng tiếng khác.

## Chuẩn bị

Dùng Linux amd64 với Git, gzip, Rust stable hỗ trợ edition 2024, linker C và Go theo `go.mod`. Không dùng `target-cpu=native` khi build cho Xeon X5650. Từ thư mục `services/stt`:

```sh
bash tinyasr/build.sh
GOWORK=off go test ./...
GOWORK=off CGO_ENABLED=0 go build -trimpath -o stt .
```

Script lấy đúng phiên bản [TinyASR](https://github.com/dkaraush/tinyasr) ghi trong `build.sh`, giải nén các model INT4, Silero VAD và TinyLID vào `tinyasr/dist`. Giữ tệp giấy phép đi kèm. Không cần mạng để nhận dạng sau khi cài.

## Chuyển từng worker

1. Đợi worker rảnh. Sao lưu binary, unit và cấu hình hiện tại. Giữ ffmpeg, ffprobe, flock và khóa dùng chung `/opt/whisper/transcribe.lock` như cấu hình cũ.
2. Chép nội dung `tinyasr/dist/` vào `/opt/hquizlet-stt/tinyasr/` trên worker, giữ quyền chạy của `hq-tinyasr`. Thử với một đoạn tiếng Nhật có lời nói trước khi thay binary:

```sh
dir=/opt/hquizlet-stt/tinyasr
tmp=$(mktemp -d)
ffmpeg -v error -i sample.wav -vn -ar 16000 -ac 1 -f s16le "$tmp/audio.pcm"
"$dir/hq-tinyasr" "$dir" ja "$tmp/audio.pcm" "$tmp/test.srt"
cat "$tmp/test.srt"
rm -f "$tmp/audio.pcm" "$tmp/test.srt"
rmdir "$tmp"
```

3. Cài binary Go mới tại `/opt/hquizlet-stt/stt` và đặt `STT_ENGINE=tinyasr` trong `/etc/hquizlet-stt/service.env`. Nếu dùng thư mục khác, đặt `STT_TINYASR_DIR` thành đường dẫn tuyệt đối. Unit mẫu `deploy/worker.service` chọn TinyASR nếu không có giá trị ghi đè trong EnvironmentFile.
4. Khởi động lại service worker. Kiểm tra `GET /healthz` trực tiếp trên worker với CA và token worker hiện có. Trường `engine` phải là `tinyasr`. Kiểm tra SRT, thời gian xử lý và RAM với âm thanh thực tế trước khi chuyển máy còn lại.

Để quay về Whisper, đặt `STT_ENGINE=whisper` trong file cấu hình worker và khởi động lại. Giữ binary và model Whisper cũ cho đến khi hoàn tất kiểm tra. Không có chuyển đổi ngầm khi model lỗi.
