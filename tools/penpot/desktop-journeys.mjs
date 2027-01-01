// Desktop prototype. Read-only unless --apply is supplied.
import assert from "node:assert/strict";
import {BASE,EMAIL,PASSWORD,rpcJson,updateFile,PageBuilder,FrameCtx,tmap,tk,tu,N} from "./neu-builder.mjs";
const file="c66179ad-bb09-80e3-8009-2e8b63a86850";
const project="9974c212-19f7-8047-8009-2d18c3a1a276";
const team="9974c212-19f7-8047-8009-2d18c391e30c";
assert.equal(BASE,"http://localhost:9010");
const {cookie,ok}=await rpcJson("login-with-password",{email:EMAIL,password:PASSWORD});
assert(ok&&cookie);
async function read(cmd,args){
  const r=await rpcJson(cmd,args,cookie);
  assert(r.ok,cmd);
  return r.data;
}
assert((await read("get-projects",{"team-id":team})).some(p=>p.id===project&&p.name==="HQuizlet Platform"));
assert((await read("get-project-files",{"project-id":project})).some(f=>f.id===file&&f.name==="HQuizlet v2 · Soft UI (CodePen Redesign)"));
const current=()=>read("get-file",{id:file});
const before=await current();
const ids=["ec6c5b0c-fa8b-4cbb-84ad-ac3ac633360c","c66179ad-bb09-80e3-8009-2e8b63a88329","68023f34-dac4-4348-8fe7-99693255c414","99861922-4504-4d3e-ad86-a9dc9993ddc9","da9f064e-f478-4762-b3f9-2b4428b69368","869f41d3-0927-40fb-96d0-1a92e3100f1f"];
// Existing buttons in reading order, grouped by original frame
const targets=[
["login","login learn create google delete learn",""],
["google 1 role","google 0 2","role 1"],
["create learn quiz 1","create learn wrong"],
["3 sort","3 folder","3 add share edit","0 publish card template"],
["folder share edit prev weak known next","exit submit flag save q13 q15","end locked round"],
["new join create","new host invite","new saved prev next","new wallet","new assign u1 u2 u3 u4 u5"]
];
// key, audience, title, focal content, detail, rows, primary, secondary
const catalog=[
`login|A|Trường nhập liệu|Kiểm tra email|Trạng thái lỗi khi đăng nhập|Email / an@,Vui lòng nhập đủ tên miền,Mật khẩu / ••••••••|Thử lại>1
learn|S|Thẻ học tương tác|挑戦|Thẻ 01 / 06|Mặt trước / ちょうせん,Mặt sau / Thử thách,Tiến độ / 1 trong 6|Xem bảng thành phần>1
create|T|Trạng thái lưu|Đang tải…|Lưu học phần trong nền|Đã lưu / 18 thẻ,Đang lưu / 2 thẻ,Lỗi mạng / Giữ bản nháp|Thử lại>done
google|A|Đăng nhập bên ngoài|Tiếp tục với Google|Xác nhận trước khi chuyển trang|Tài khoản mẫu / an@example.org,Phạm vi / Email và tên|Quay lại>1
delete|A|Xác nhận thao tác|Xóa bộ thẻ?|Không thể hoàn tác|Học phần / Kanji N3,Số thẻ / 24,Phạm vi / Thư viện cá nhân|Xác nhận xóa>done|Hủy>1
done|A|Phản hồi thao tác|Đã hoàn tất|Trạng thái thành công|Cập nhật danh sách,Đưa focus về nút ban đầu|Về thư viện UI>1`,
`role|A|Chào mừng trở lại|Mở không gian học|Chọn vai trò để xem bản mẫu|Học sinh / Học và ôn tập>student,Giáo viên / Quản lý lớp>teacher|Vào học>student|Vào lớp dạy>teacher
student|S|Hôm nay|24 thẻ đến hạn|Tiếp tục từ lần học gần nhất|Kanji N3 / 12 thẻ,Ngữ pháp / 8 thẻ,Hội thoại / 4 thẻ|Xem vai trò khác>role|Đăng xuất>0
teacher|T|Lớp của tôi|2 lớp đang dạy|Lịch dạy hôm nay|08:00 / Kanji N3,14:00 / Luyện nghe,6 bài cần xem lại|Xem vai trò khác>role|Đăng xuất>0
google|A|Tiếp tục với Google|Chọn tài khoản|Mô phỏng đăng nhập ngoài|Minh An / an@example.org>role,Dùng tài khoản khác>0|Tiếp tục>role|Hủy>0
forgot|A|Quên mật khẩu|Khôi phục tài khoản|Gửi hướng dẫn đến email đã đăng ký|Email / an@example.org,Kiểm tra cả thư mục Spam|Gửi hướng dẫn>sent|Quay lại>0
sent|A|Kiểm tra hộp thư|Đã nhận yêu cầu|Nếu email hợp lệ bạn sẽ nhận hướng dẫn|Email / a•••@example.org,Chưa nhận được thư?>forgot|Đăng nhập>0
register|T|Đăng ký giáo viên|Hồ sơ giảng dạy|Tài khoản giáo viên|Họ tên / Minh Anh,Email / anh@example.org,Mật khẩu / ••••••••|Gửi mã xác thực>otp|Đăng ký học sinh>1
otp|T|Xác thực email|4  8  2  6  3  1|Mã mẫu dành cho giáo viên|Email / anh@example.org,Đổi email>register|Xác nhận>teacher|Quay lại>register`,
`create|S|Tạo mới|Bạn muốn tạo gì?|Chọn loại học liệu|Bộ thẻ cá nhân>draft,Bộ thẻ từ câu hay sai>wrong,Bài cho lớp>teacher|Tạo bộ thẻ>draft|Góc giáo viên>teacher
draft|S|Thẻ mới|Kanji N3|Bản nháp cá nhân|Thuật ngữ / 挑戦,Cách đọc / ちょうせん,Nghĩa / Thử thách|Lưu và học>learn|Hủy>0
teacher|T|Tổng quan lớp|18 học viên|Lớp N3 buổi sáng|Đã ôn / 12 bạn,Cần hỗ trợ / 6 bạn,Đến hạn / 24 thẻ|Giao lượt ôn>assign|Về trang học>0
assign|T|Giao ôn tập|24 thẻ Kanji|Kiểm tra trước khi giao|Lớp / N3 buổi sáng,Người nhận / 18 học viên,Hạn / Thứ sáu|Xác nhận giao>assigned|Hủy>teacher
assigned|T|Đã giao bài|N3 buổi sáng|18 học viên đã được giao bài|Chưa bắt đầu / 18,Đã hoàn thành / 0|Về tổng quan>teacher
learn|S|Ôn tập thông minh|挑戦|Thẻ 01 / 24   •   ちょうせん|Nhấn để xem nghĩa>flip,Ví dụ / 新しいことに挑戦する。|Lật thẻ>flip|Về hàng đợi>1
flip|S|Mặt sau|Thử thách|挑戦   /   Danh từ|Ví dụ / Thử sức với điều mới,Ôn lại sau>wrong|Đã nhớ>next|Chưa nhớ>wrong
next|S|Ôn tập thông minh|確認|Thẻ 02 / 24   •   かくにん|Đã lưu thẻ trước,Thẻ trước>learn|Xem nghĩa>answer|Dừng ôn>1
answer|S|Mặt sau|Xác nhận|確認   /   Danh từ|Ví dụ / 予約を確認する。,Xác nhận đặt chỗ|Về hàng đợi>1
wrong|S|Bộ thẻ cần luyện|3 từ hay sai|Xem lại trước khi lưu|挑戦 / Thử thách,確認 / Xác nhận,努力 / Nỗ lực|Lưu và ôn>learn|Hủy>1
quiz|S|Quiz nhanh|挑戦 nghĩa là gì?|Chọn đáp án đúng|A / Thử thách>result,B / Xác nhận>retry,C / Nỗ lực>retry|Xem gợi ý>flip|Thoát>0
retry|S|Xem lại|Chưa chính xác|挑戦 đọc là ちょうせん|Gợi ý / Thử sức với điều mới|Chọn lại>quiz
result|S|Kết quả|Chính xác!|挑戦 nghĩa là thử thách|Đã trả lời / 1 trên 1,Độ chính xác / 100%|Tiếp tục ôn>learn|Về trang chủ>0`,
`sort|S|Sắp xếp thư viện|Thứ tự hiển thị|Chọn cách tìm học phần|Mới nhất>0,Tên A đến Z>alpha,Đã đánh dấu>fav|Giữ thứ tự cũ>0
alpha|S|Thư viện|Tên A đến Z|Học phần đã sắp xếp|Hội thoại N3>2,Kanji N3>2,Ngữ pháp N3>2|Đổi thứ tự>sort
fav|S|Yêu thích|2 học phần|Đã đánh dấu sao|Kanji N3>2,Ngữ pháp N3>2|Về thư viện>0
folder|S|Tạo thư mục|Tiếng Nhật N3|Thư mục cá nhân|Tên / Tiếng Nhật N3,Mô tả / Luyện thi JLPT,Hiển thị / Riêng tư|Tạo và thêm bài>add|Hủy>1
add|S|Thêm học phần|Tiếng Nhật N3|Chọn học phần từ thư viện|Đã chọn / Kanji N3,24 thẻ / Nhật sang Việt|Thêm vào thư mục>2|Hủy>1
share|S|Liên kết thư mục|Tiếng Nhật N3|Quyền truy cập không thay đổi|Người có quyền / Chỉ xem,Liên kết / …/folders/n3|Sao chép>copied|Hủy>2
copied|S|Đã sao chép|Liên kết thư mục|Sẵn sàng chia sẻ|Tiếng Nhật N3 / Chỉ xem|Xong>2
edit|S|Sửa thư mục|Tiếng Nhật N3|Cập nhật thông tin|Tên / Tiếng Nhật N3,Mô tả / Ôn thi tháng 12|Lưu thay đổi>2|Hủy>2
publish|T|Kiểm tra học phần|Xuất bản bài học?|Xem lại trước khi công bố|Tiêu đề / Kanji N3,Phạm vi / Lớp N3,Ngôn ngữ / Nhật sang Việt|Xuất bản>published|Sửa tiếp>3
published|T|Đã xuất bản|Kanji N3|Học phần sẵn sàng để chia sẻ|Lớp N3 / 18 học viên,Trạng thái / Đang hiển thị|Về thư viện>0
card|T|Thêm thẻ mới|努力|Thẻ tiếp theo trong bộ Kanji|Cách đọc / どりょく,Nghĩa / Nỗ lực,Ví dụ / 努力を続ける。|Lưu thẻ>3|Hủy>3
template|T|Mẫu Excel|hquizlet.xlsx|Xem trước cấu trúc tệp|Cột A / Thuật ngữ,Cột B / Nghĩa,Cột C / Ví dụ|Thử nhập tệp>import|Quay lại>3
import|T|Kiểm tra tệp|23 / 24 hợp lệ|Còn một dòng cần sửa|Dòng 12 / Thiếu nghĩa,Thuật ngữ / 努力|Sửa dòng 12>card|Chọn lại>template`,
`folder|S|Thư mục N3|Học phần gần đây|Chọn chế độ học|Thẻ ghi nhớ>0,Đề thi thử>1,Live Quiz>join|Tiếp tục học>0
share|S|Chia sẻ|Kanji N3|Liên kết chỉ đọc|Phạm vi / Thành viên lớp,Đường dẫn / …/sets/n3|Sao chép>copied|Hủy>0
copied|S|Đã sao chép|Liên kết học phần|Quyền xem vẫn giữ nguyên|Kanji N3 / Chỉ đọc|Xong>0
edit|T|Chỉnh sửa thẻ|挑戦|Cập nhật thẻ trong học phần|Cách đọc / ちょうせん,Nghĩa / Thử thách,Ví dụ / 新しいことに挑戦する。|Lưu>0|Hủy>0
prev|S|Thẻ trước|準備|じゅんび|Nghĩa / Chuẩn bị,Ví dụ / 旅行の準備|Thẻ sau>0
weak|S|Cần luyện thêm|挑戦|Đã thêm vào hàng ôn lại|Nghĩa / Thử thách,Trạng thái / Chưa nhớ|Thẻ tiếp theo>next|Hoàn tác>0
known|S|Đã thuộc|挑戦|Đã cập nhật tiến độ|Nghĩa / Thử thách,Trạng thái / Đã nhớ|Thẻ tiếp theo>next|Hoàn tác>0
next|S|Thẻ tiếp theo|確認|かくにん|Nghĩa / Xác nhận,Ví dụ / 予約を確認する。|Thẻ trước>0|Luyện viết>write
flip|S|Mặt sau|Thử thách|挑戦   •   ちょうせん|新しいことに挑戦する。,Thử sức với điều mới|Đã thuộc>known|Chưa nhớ>weak
write|S|Luyện viết|Thử thách|Viết từ bằng tiếng Nhật|Câu trả lời mẫu / 挑戦,Gợi ý / ちょうせん|Kiểm tra>known|Về thẻ>0
match|S|Ghép thẻ|挑戦|Chọn nghĩa phù hợp|Nỗ lực>weak,Thử thách>known,Xác nhận>weak|Thoát>0
exit|S|Thoát bài thi?|14 / 45 câu|Bạn còn 31 câu chưa trả lời|Đã đánh dấu / 2 câu,Thời gian còn lại / 34:18|Tiếp tục làm bài>1|Thoát>folder
submit|S|Nộp bài thi?|31 câu còn trống|Bạn không thể sửa sau khi nộp|Đã làm / 14 câu,Xem câu đánh dấu>flag,Câu chưa làm>q15|Xác nhận nộp>result|Quay lại>1
result|S|Đã nộp bài|14 / 45 câu|Bài làm đã được ghi nhận|Chưa trả lời / 31 câu,Điểm / Chờ công bố|Về học phần>0
flag|S|Câu đánh dấu|3 câu|Đã đánh dấu câu 14|Câu 03,Câu 09,Câu 14>1|Tiếp tục>q15|Bỏ đánh dấu>1
save|S|Đã lưu mẫu câu|わけにはいかない|Bộ thẻ tạm N3|Nghĩa / Không thể làm vì trách nhiệm,Câu nguồn / 14|Tiếp tục thi>1
q13|S|Câu 13 / 45|昨日は雨でした。|Chọn nghĩa đúng|A / Hôm qua trời mưa>1,B / Hôm nay trời mưa>1|Câu sau>1
q15|S|Câu 15 / 45|明日は休みです。|Chọn nghĩa đúng|A / Ngày mai được nghỉ>submit,B / Hôm qua được nghỉ>submit|Câu trước>1
end|T|Kết thúc phiên?|Live Quiz N3|Ngừng nhận câu trả lời mới|Mã phòng / 842 910,Giữ kết quả đã gửi|Kết thúc>report|Hủy>2
report|T|Báo cáo phiên|16 người tham gia|Phiên đã kết thúc|Đúng trung bình / 75%,Cần ôn thêm / 4 người|Xem lại phòng>2
locked|T|Đã khóa đáp án|75% đúng|12 trên 16 người chọn đúng|A / 12 lượt,B / 3 lượt,C / 1 lượt|Câu tiếp theo>round|Kết thúc>end
round|T|Live Quiz|確認 nghĩa là gì?|Đang nhận câu trả lời|A / Xác nhận,B / Chuẩn bị,C / Nỗ lực|Khóa đáp án>locked|Kết thúc>end
join|S|Live Quiz|842 910|Phòng học sinh|Tên / Minh An,Lớp / N3 buổi sáng|Vào phòng>play|Thoát>folder
play|S|Live Quiz|確認 nghĩa là gì?|Chọn một đáp án|A / Xác nhận>wait,B / Chuẩn bị>wait,C / Nỗ lực>wait|Rời phòng>folder
wait|S|Đã gửi đáp án|Chờ giáo viên|Câu trả lời đã được ghi nhận|Phòng / 842 910|Về học phần>0`,
`new|T|Tạo mới|Không gian lớp|Chọn tác vụ|Tạo lớp>create,Tạo Live Quiz>host,Giao bài>assignWork|Tạo lớp>create|Về lớp>0
join|S|Tham gia lớp|N3 buổi sáng|Kiểm tra lớp trước khi tham gia|Mã lớp / N3A482,Giáo viên / Minh Anh|Tham gia>student|Hủy>0
student|S|Lớp của tôi|N3 buổi sáng|Lộ trình cá nhân|Bài tập>work,Video bài giảng>video,Thành viên>members|Tiếp tục học>1|Về danh sách>0
create|T|Tạo lớp học|N3 buổi sáng|Bạn sẽ là chủ lớp|Tên lớp / N3 buổi sáng,Môn / Tiếng Nhật,Hiển thị / Riêng tư|Tạo lớp>teacher|Hủy>0
teacher|T|Lớp tôi dạy|N3 buổi sáng|18 học viên|Giao bài>assignWork,Mã mời>invite,Tiến độ học viên>progress|Tạo Live Quiz>host|Danh sách lớp>0
assignWork|T|Giao bài|Đọc hiểu bài 12|Lớp N3 buổi sáng|Hạn / 20:00 hôm nay,Người nhận / 18 học viên|Giao cho lớp>progress|Hủy>teacher
progress|T|Tiến độ|12 / 18 đã nộp|Đọc hiểu bài 12|Thanh Hà / Đã nộp,Minh An / Chưa nộp,Khánh Vy / Đã nộp|Về lớp>teacher
host|T|Tạo Live Quiz|Kanji N3|Cấu hình phòng|Số câu / 10,Thời gian / 30 giây,Lớp / N3 buổi sáng|Mở phòng>lobby|Hủy>teacher
lobby|T|Phòng chờ|842 910|16 / 18 học viên đã vào|Thanh Hà / Sẵn sàng,Minh An / Sẵn sàng,Khánh Vy / Sẵn sàng|Bắt đầu>live|Đóng phòng>teacher
live|T|Đang trình chiếu|確認 nghĩa là gì?|Câu 01 / 10|A / Xác nhận,B / Chuẩn bị,C / Nỗ lực|Xem kết quả>score
score|T|Kết quả mẫu|12 / 16 đúng|Đáp án A|Xác nhận / 12,Chuẩn bị / 3,Nỗ lực / 1|Về lớp>teacher
invite|T|Mã mời lớp|N3A482|Bản mẫu nhập mã thủ công|N3 buổi sáng,Chỉ chia sẻ với học viên của lớp|Sao chép mã>copy|Về lớp>1
copy|T|Đã sao chép|N3A482|Mã tham gia lớp|N3 buổi sáng|Xong>1
work|S|Bài tập|Đọc hiểu bài 12|Hạn 20:00 hôm nay|Trạng thái / Chưa nộp,Tài liệu / Module 02|Mở tài liệu>2|Về lớp>student
video|S|Video song ngữ|駅はどこですか。|02:15 / 08:12|Nhà ga ở đâu?,駅 / Nhà ga,どこ / Ở đâu|Lưu từ>saved|Về lớp>student
members|S|Thành viên|18 học viên|N3 buổi sáng|Minh Anh / Giáo viên,Thanh Hà / Học viên,Minh An / Học viên|Về lớp>student
prev|S|Trang trước|おはよう。|Bản dịch song ngữ|Chào buổi sáng.,Từ khóa / おはよう|Trang sau>2
next|S|Trang tiếp theo|また明日。|Bản dịch song ngữ|Hẹn ngày mai.,Từ khóa / 明日|Trang trước>2
saved|S|Đã lưu từ|Bộ thẻ tạm N3|Đã thêm một mục mới|Nguồn / Học theo ngữ cảnh|Tiếp tục đọc>2
wallet|S|Nạp qua VietQR|Xem trước giao dịch|Mô phỏng không chuyển tiền|Số tiền mẫu / 50.000 đ,Phí / 0 đ,Trạng thái / Chưa tạo giao dịch|Xem trạng thái mẫu>pending|Hủy>3
pending|S|Ví cá nhân|Chờ xác nhận|Số dư chưa thay đổi|Trạng thái mẫu / Đang xử lý,Không cần gửi lại yêu cầu|Về ví>3
assign|A|Gán vai trò IAM|Kiểm tra quyền|Xác nhận trước khi thay đổi|Tài khoản / Nguyễn Thu Hà,Hiện tại / Student,Thêm / Teacher|Xác nhận mẫu>audit|Hủy>4
audit|A|Nhật ký mẫu|Thay đổi quyền|Chỉ hiển thị dữ liệu minh họa|Nguyễn Thu Hà / Thêm Teacher,Phạm vi / Nền tảng|Về quản trị>4
overview|A|Tổng quan|5 tài khoản mẫu|Quản lý người dùng|Đang hoạt động / 4,Đã khóa / 1,Nhật ký>audit|Danh sách>4
`+["Nguyễn Minh Hùng","Phạm Thanh Hương","Nguyễn Thu Hà","Lê Đức Minh","Tài khoản spam #92"].map((n,i)=>`u${i+1}|A|Chi tiết người dùng|${n}|Thông tin tài khoản|Vai trò / ${["PlatformAdmin","Teacher","Student","Student","Student"][i]},Trạng thái / ${i===4?"Đã khóa":"Hoạt động"}|Về danh sách>4`).join("\n")
];
const changes=[],plans=[];
for(const [p,id] of ids.entries()){
 const page=before.data.pagesIndex[id],all=Object.values(page.objects);
 const originals=all.filter(o=>o.type==="frame"&&o.width===1440&&/^\d\d/.test(o.name)).sort((a,b)=>a.x-b.x);
 assert.equal(originals.length,targets[p].length);
 const pb=new PageBuilder(id),h=originals[0].height;
 const frames=originals.map(o=>new FrameCtx(pb,o.id,o.x,o.y,1440,h));
 const nodes=new Map(originals.map((o,i)=>[String(i),o.id]));
 const rows=catalog[p].trim().split("\n").map(s=>s.split("|"));
 const boards=rows.map(([key,role,title],i)=>{
   const b=pb.board("UX · "+key+" · "+title,80+i%4*1540,h+180+Math.floor(i/4)*(h+100),1440,h,"#F1F5FC");
   nodes.set(key,b.frameId);
   return b;
 });
 let count=0,buttons=0;
 function tap(b,x,y,w,height,key){
   assert(nodes.has(key),key);
   assert(x>=0&&x+w<=1440&&y>=0&&y+height<=h,key);
   b.rect(x,y,w,height,{name:"UX tap "+key,opacity:.001,fill:N.white,r:4});
   const c=pb.changes.at(-1);
   c[c.indexOf("~:obj")+1].push("~:interactions",[tmap({"event-type":tk("click"),"action-type":tk("navigate"),destination:tu(nodes.get(key)),"preserve-scroll":false})]);
   count++;
 }
 frames.forEach((b,i)=>{
   const list=all.filter(o=>o.name.startsWith("Btn")&&o.x>=b.ox&&o.x<b.ox+1440&&o.y>=b.oy&&o.y<b.oy+h).sort((a,b)=>a.y-b.y||a.x-b.x);
   const dest=targets[p][i].split(" ").filter(Boolean);
   assert.equal(list.length,dest.length);
   list.forEach((o,j)=>tap(b,o.x-b.ox,o.y-b.oy,o.width,o.height,dest[j]));
   buttons+=list.length;
 });
 const tabs=(i,x,y,w,keys)=>keys.forEach((k,j)=>{if(k)tap(frames[i],x+j*w,y,w,42,k)});
 if(p===1){
   tap(frames[0],390,510,420,33,"forgot");
   tabs(1,546+220,334,150,["","register"]);
 }
 if(p===2)for(let i=0;i<3;i++)tap(frames[0],280+i*384,562,362,206,"learn");
 if(p===3){
   for(let i=0;i<2;i++)tabs(i,1038,92,122,[i?"0":"","1","fav"]);
   tap(frames[1],280,238,548,212,"2");
 }
 if(p===4){
   tabs(0,430,96,142,["","write","1","match"]);
   tap(frames[0],320,260,800,260,"flip");
 }
 if(p===5){
   tabs(0,1096,92,152,["student","teacher"]);
   tabs(1,280,266,184,["","work","video","members"]);
   tabs(2,1042,86,180,["","video"]);
   tabs(4,884,100,130,["overview","","assign","audit"]);
 }
 rows.forEach(([key,role,title,focus,desc,items,primary,secondary],i)=>{
   const b=boards[i], accent=role==="T"?"#6233AD":role==="S"?"#174CC5":"#116358";
   const ink="#14254A",muted="#495E7C",white="#FFFFFF";
   const txt=(x,y,s,w,size,color=ink,weight=600,align="left")=>b.text(x,y,s,{w,size,color,weight,align,h:Math.ceil(size*1.55)});
   const box=(x,y,w,height,fill,r=18)=>b.rect(x,y,w,height,{fill,r});
   const center=(x,y,s,w,size,color)=>txt(x,y,s,w,size,color,700,"center");
   box(0,0,1440,88,white,0);
   txt(76,25,"HQuizlet",190,26,accent,800);
   txt(274,33,["Hệ thống thiết kế","Tài khoản","Trang chủ và ôn tập","Thư viện","Không gian học","Lớp học và tài khoản"][p],540,16,muted);
   box(1128,20,224,48,"#EFF3FA",24);
   center(1128,33,role==="S"?"Học sinh":role==="T"?"Giáo viên":p===5?"Quản trị viên":"HQuizlet   /   UI",224,15,accent);
   const back=role==="A"&&p===5?"4":key==="pending"?"3":"0";
   txt(102,137,"‹    "+originals[Number(back)].name.split(" · ").at(-1).split("(")[0],780,16,accent);
   tap(b,90,126,372,48,back);
   txt(100,188,title,1100,38,ink,800);
   const isCard=/[\u3000-\u9fff]/u.test(focus),dark=["play","live","locked","round","lobby","wait","join"].includes(key);
   const panel=dark?"#192349":isCard?white:accent;
   const fg=isCard&&!dark?ink:white;
   b.neuCard(100,290,570,474,{fill:panel,r:30});
   box(100,290,570,474,panel,30);
   center(132,344,isCard?"日 本 語     /     N3":dark?"LIVE    /    HQUIZLET":title.toUpperCase(),506,15,fg);
   const size=focus.length<6?68:focus.length<13?44:focus.length<19?34:28;
   center(116,493-size*.64,focus,538,size,fg);
   center(125,588,desc,520,desc.length>36?16:18,fg);
   for(let j=0;j<5;j++)box(304+j*34,690,24,5,j===0?fg:isCard&&!dark?"#DAE2F4":"#98ADD9",3);
   if(p===2&&key==="learn")tap(b,100,290,570,474,"flip");
   b.neuCard(710,290,630,474,{fill:white,r:30});
   txt(752,328,items.includes(">")?"Chọn để tiếp tục":items.includes(" / ")?"Thông tin chi tiết":"Ghi chú",500,21,ink,750);
   items.split(",").forEach((row,j)=>{
     const [label,dest]=row.split(">"),[left,right]=label.split(" / "),y=388+j*72;
     box(750,y,550,60,"#F1F5FC",12);
     txt(770,y+18,left,right?220:488,16,dest?accent:ink,650);
     if(right)txt(975,y+18,right,desc.length>50?250:280,15,muted,550,"right");
     if(dest){txt(1264,y+12,"›",26,24,accent);tap(b,750,y,550,60,dest)}
   });
   [primary,secondary].forEach((item,j)=>{
     if(!item)return;
     const [label,dest]=item.split(">"),x=j?750:secondary?1000:750,w=j?230:secondary?300:550;
     box(x,660,w,60,j?"#E8EEF9":key==="delete"?"#AA243F":accent,16);
     center(x,678,label,w,16,j?accent:white);
     tap(b,x,660,w,60,dest);
   });
 });
 plans.push({id,count,buttons,length:rows.length});
 console.log(page.name,rows.length,"screens",count,"links",buttons,"original buttons");
 changes.push(...pb.changes);
}
function verify(snapshot){
 assert.deepEqual(snapshot.data.pages,before.data.pages);
 for(const {id,count,length} of plans){
   const objects=snapshot.data.pagesIndex[id].objects;
   const all=Object.values(objects);
   assert.equal(all.filter(o=>o.name.startsWith("UX · ")).length,length);
   const taps=all.filter(o=>o.name.startsWith("UX tap "));
   assert.equal(taps.length,count);
   for(const t of taps){
     const link=t.interactions[0];
     assert.equal(link.eventType,"click");
     if(link.actionType==="open-url")assert(link.url.startsWith(BASE+"/#/view?file-id="+file+"&"));
     else assert.equal(objects[link.destination]?.type,"frame");
   }
 }
 console.log("Verified revision",snapshot.revn);
}
console.log(changes.length,"objects",JSON.stringify(changes).length,"bytes");
if(ids.some(id=>Object.values(before.data.pagesIndex[id].objects).some(o=>o.name.startsWith("UX · "))))verify(before);
else if(process.argv.includes("--apply")&&process.argv[1].endsWith("desktop-journeys.mjs")){
 assert.deepEqual(ids.map(id=>Object.keys(before.data.pagesIndex[id].objects).length),[234,124,335,457,281,573]);
 assert.equal((await current()).revn,before.revn);
 await updateFile(cookie,file,before.revn,before.vern??0,changes);
 verify(await current());
}
export {ids,before,current,BASE,file,cookie,updateFile};
