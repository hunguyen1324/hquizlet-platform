// Role journeys on page 06. Read-only unless explicitly invoked with --apply.
import assert from "node:assert/strict";
import {BASE,EMAIL,PASSWORD,rpcJson,updateFile,PageBuilder,tmap,tk,tu,N} from "./neu-builder.mjs";
const page="32b22612-f0a7-482a-82ad-b549a31a2b20";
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
const objects=before.data.pagesIndex[page].objects;
const frames=Object.values(objects).filter(o=>o.type==="frame"&&o.width===390).sort((a,b)=>a.y-b.y||a.x-b.x);
const pb=new PageBuilder(page);
// key | title | hero | description | rows (optional destination) | primary | secondary
const data=`
S01|Thư viện của tôi|Học gần đây|3 học phần đã lưu|Tiếng Nhật N3>S02,Thư mục của tôi>S13,Sắp xếp theo ngày>S14|Ôn thẻ đến hạn>0|Học từ câu sai>S15
S02|Tiếng Nhật N3|Bài 04|Từ vựng   /   24 thẻ|Thẻ ghi nhớ>S03,Kiểm tra nhanh>S07,Chia sẻ học phần>S16|Học tiếp>S03|Về thư viện>S01
S03|Ôn tập|準備|じゅんび   •   Danh từ|Tiến độ / 18 trên 24,Chạm vào thẻ để lật>S04|Xem nghĩa>S04|Thẻ tiếp theo>S05
S04|Ôn tập|Chuẩn bị|旅行の準備をする。|Chuẩn bị cho chuyến đi.,Xem lại mặt trước>S03|Đã thuộc>S05|Chưa nhớ>S06
S05|Đã lưu tiến độ|確認|かくにん   •   Danh từ|Tiến độ / 19 trên 24,Thẻ trước>S03|Xem nghĩa>S17|Kết thúc lượt ôn>10
S06|Luyện thêm|準備|Đã đưa vào nhóm cần ôn|Nghĩa / Chuẩn bị,Lật lại thẻ>S04|Tiếp tục>S05|Xem nhóm cần ôn>10
S07|Kiểm tra nhanh|準備 nghĩa là gì?|Câu 01 / 02|A    Chuẩn bị>S08,B    Xác nhận>S18,C    Nỗ lực>S18|Đánh dấu xem lại>S19|Thoát về học phần>S02
S08|Kiểm tra nhanh|確認 nghĩa là gì?|Câu 02 / 02|A    Nỗ lực>S20,B    Xác nhận>S09,C    Chuẩn bị>S20|Câu trước>S07|Xem lại bài>S19
S09|Xác nhận nộp bài|2 / 2 câu|Sau khi nộp bạn không thể sửa|01    Chuẩn bị>S07,02    Xác nhận>S08|Nộp bài>S10|Quay lại>S08
S10|Kết quả|2 / 2 đúng|Bạn đã hoàn thành bài kiểm tra|準備     Chuẩn bị>S04,確認     Xác nhận>S17|Ôn tập tiếp>0|Về lớp>1
S11|Tham gia lớp|N3 · Nhóm A|Giáo viên   /   Minh Anh|Mã lớp     N3A482,18 học viên|Xác nhận tham gia>1|Hủy>2
S12|Bài học video|08:12|Hội thoại tại nhà ga|00:00    Mở đầu>S21,02:15    Mua vé>S21,05:40    Hỏi đường>S21|Phát bài học>S21|Quay lại lớp>1
S13|Thư mục|Tiếng Nhật|3 học phần|Từ vựng bài 04>S02,Thêm học phần>S22,Sửa tên thư mục>S23|Tạo thư mục mới>S24|Trở về>S01
S14|Sắp xếp|Thứ tự hiển thị|Chọn một cách sắp xếp|Mới nhất>S01,Tên từ A đến Z>S25,Lần học gần đây>S01|Giữ thứ tự hiện tại>S01
S15|Thẻ cần luyện|3 từ hay sai|Đã chọn từ lượt ôn gần nhất|準備    Chuẩn bị,確認    Xác nhận,努力    Nỗ lực|Ôn lại 3 thẻ>S03|Lưu thành học phần>S26
S16|Chia sẻ|Tiếng Nhật N3|Chỉ người có quyền mới xem được|Liên kết   /   …/sets/n3|Sao chép liên kết>S27|Hủy>S02
S17|Ôn tập|Xác nhận|予約を確認する。|Xác nhận đặt chỗ.,Xem mặt trước>S05|Đã thuộc>10|Chưa nhớ>S15
S18|Xem giải thích|Chuẩn bị|Đáp án đúng là A|準備    Chuẩn bị,確認    Xác nhận|Thử lại>S07
S19|Câu đã đánh dấu|01|Kiểm tra trước khi nộp|01    準備 nghĩa là gì?>S07,02    確認 nghĩa là gì?>S08|Tiếp tục làm bài>S08
S20|Xem giải thích|Xác nhận|Đáp án đúng là B|確認    Xác nhận,努力    Nỗ lực|Thử lại>S08
S21|Hội thoại|切符をください|02:15   /   08:12|Cho tôi một vé.,切符    Vé,Quay lại mục lục>S12|Lưu từ vào bộ thẻ>S26|Về lớp>1
S22|Thêm học phần|Tiếng Nhật|Chọn học phần từ thư viện|Từ vựng N3>S26,Hội thoại N3>S26|Hủy>S13
S23|Đổi tên thư mục|Tên thư mục|Tối đa 60 ký tự|Tiếng Nhật N3|Lưu thay đổi>S13|Hủy>S13
S24|Thư mục mới|Tên thư mục|Chỉ mình tôi|Tiếng Nhật|Tạo thư mục>S13|Hủy>S01
S25|Thư viện|A – Z|Đã sắp xếp theo tên|Hội thoại N3>S12,Tiếng Nhật N3>S02|Đổi thứ tự>S14
S26|Đã lưu|Thư viện của tôi|Bạn có thể học lại bất cứ lúc nào|Xem học phần>S02|Mở thư viện>S01|Về lớp>1
S27|Đã sao chép|Liên kết học phần|Quyền truy cập vẫn giữ nguyên|Tiếng Nhật N3|Xong>S02
S28|Live Quiz|482 631|Mã phòng do giáo viên cung cấp|Tên hiển thị    Minh An,Lớp    N3 · Nhóm A|Vào phòng>S29|Thoát>1
S29|Phòng chờ|16 / 18|Đang chờ giáo viên bắt đầu|Minh An    Bạn,Thanh Hà,Khánh Vy|Xem câu hỏi mẫu>S30|Rời phòng>1
S30|Live Quiz|準備 nghĩa là gì?|Câu 01   /   Chọn một đáp án|A    Chuẩn bị>S31,B    Nỗ lực>S31,C    Xác nhận>S31|Về phòng chờ>S29
S31|Đã trả lời|Đã ghi nhận|Chờ giáo viên khóa đáp án|Câu 01    Đã gửi|Xem kết quả mẫu>S32
S32|Kết quả Live|Chuẩn bị|Đáp án đúng   /   A|準備    じゅんび,14 trên 16 bạn trả lời đúng|Quay về lớp>1
S33|Lớp học|N3 · Nhóm A|Giáo viên   /   Minh Anh|Bài của lớp>1,Video hội thoại>S12,Tham gia Live Quiz>S28|Mở bài gần nhất>1|Tham gia lớp khác>S11
T01|Tạo học phần|Từ vựng bài 04|Bản nháp   /   Chỉ mình tôi|Ngôn ngữ    Nhật → Việt,Nhập từ Excel>T03,Thêm thẻ thủ công>T02|Soạn thẻ>T02|Hủy>3
T02|Soạn thẻ|Thẻ 01|Nhập thuật ngữ và nghĩa|Thuật ngữ    準備,Nghĩa    Chuẩn bị,Ví dụ    旅行の準備をする。|Thêm thẻ mới>T04|Xem trước>T05
T03|Nhập Excel|Bảng tính .xlsx|Mỗi dòng là một thẻ|Cột A    Thuật ngữ,Cột B    Nghĩa,Tải file mẫu Excel>T06|Chọn tệp mẫu>T07|Nhập thủ công>T02
T04|Soạn thẻ|Thẻ 02|Thẻ trước đã lưu vào bản nháp|Thuật ngữ    確認,Nghĩa    Xác nhận,Thẻ trước>T02|Xem trước>T05
T05|Xem trước|Từ vựng bài 04|Kiểm tra nội dung trước khi đăng|準備    Chuẩn bị>T02,確認    Xác nhận>T04,Thêm thẻ>T04|Xuất bản>T08|Chỉnh sửa>T02
T06|Tệp mẫu|hquizlet.xlsx|Bản xem trước tệp tải xuống|Thuật ngữ    Nghĩa,努力    Nỗ lực|Quay lại nhập Excel>T03
T07|Kiểm tra dữ liệu|23 / 24 hợp lệ|Dòng 12 còn thiếu nghĩa|Dòng 12    努力,Tệp    tu-vung-n3.xlsx|Sửa dòng 12>T09|Chọn lại tệp>T03
T08|Xuất bản|Từ vựng bài 04|Kiểm tra phạm vi hiển thị|Ngôn ngữ    Nhật → Việt,Phạm vi    Lớp học|Xác nhận xuất bản>T10|Giữ bản nháp>3
T09|Sửa dữ liệu|Dòng 12|Các dòng còn lại được giữ nguyên|Thuật ngữ    努力,Nghĩa    Nỗ lực|Lưu và kiểm tra>T11|Hủy>T07
T10|Đã xuất bản|Từ vựng bài 04|Học phần sẵn sàng để giao|Chỉnh sửa>T05,Chia sẻ>T12|Chọn lớp>T13|Về kho học liệu>3
T11|Đã kiểm tra|24 / 24 hợp lệ|Sẵn sàng nhập vào học phần|01    準備    Chuẩn bị,02    確認    Xác nhận,12    努力    Nỗ lực|Nhập 24 thẻ>T05|Hủy>T03
T12|Chia sẻ|Liên kết lớp|Chỉ thành viên lớp được xem|Từ vựng bài 04,Quyền    Chỉ xem|Sao chép liên kết>T14|Hủy>T10
T13|Chọn lớp|Giao học phần|Từ vựng bài 04|N3 · Nhóm A    18 học viên>4,Tạo lớp học>T15|Về kho học liệu>3
T14|Đã sao chép|Liên kết lớp|Chia sẻ với thành viên lớp|Từ vựng bài 04|Xong>T10
T15|Tạo lớp học|Thông tin lớp|Bạn sẽ là chủ lớp|Tên lớp    N3 · Nhóm A,Môn học    Tiếng Nhật|Tạo lớp>T16|Hủy>T17
T16|Lời mời|N3A482|Mã tham gia lớp N3 · Nhóm A|Sao chép mã>T18,Hiển thị mã mời QR>T19,Đổi mã mời>T20|Xem thành viên>5|Về lớp>T17
T17|Lớp học|N3 · Nhóm A|18 học viên   /   2 giáo viên|Giao học phần>T13,Thành viên và mã mời>5,Theo dõi tiến độ>6|Tạo Live Quiz>T21|Tạo lớp học>T15
T18|Đã sao chép|N3A482|Chỉ gửi mã cho học viên của lớp|Lớp    N3 · Nhóm A|Xong>T16
T19|Mời vào lớp|N3A482|Mã mẫu   /   Nhập thủ công|N3 · Nhóm A|Sao chép mã>T18|Trở lại>T16
T20|Đổi mã mời|Mã cũ sẽ hết hạn|Thành viên hiện tại vẫn ở trong lớp|Mã cũ    N3A482|Xác nhận đổi mã>T22|Giữ mã cũ>T16
T21|Tạo Live Quiz|Từ vựng bài 04|Chọn cấu hình trước khi mở phòng|Lớp    N3 · Nhóm A,Số câu    10,Thời gian    30 giây mỗi câu|Mở phòng chờ>11|Hủy>T17
T22|Mã mời mới|N3B714|Mã N3A482 đã hết hạn|N3 · Nhóm A|Về danh sách lớp>T17
T23|Đã giao bài|18 học viên|Từ vựng bài 04   /   Nhóm A|Học phần    24 thẻ,Trạng thái    Đã giao|Theo dõi tiến độ>T24|Về lớp>T17
T24|Tiến độ lớp|12 / 18|Học viên đã bắt đầu   /   Bài 04|Thanh Hà    18 trên 24>T25,Minh An    Chưa bắt đầu>T26,Khánh Vy    Đã hoàn tất>T27|Xem theo nhóm>6|Về lớp>T17
T25|Hồ sơ học tập|Thanh Hà|Đã học 18 trong 24 thẻ|Đã nhớ    15,Cần luyện    3,Chưa học    6|Về tiến độ>T24
T26|Hồ sơ học tập|Minh An|Chưa bắt đầu bài 04|Chưa có dữ liệu đánh giá|Về tiến độ>T24
T27|Hồ sơ học tập|Khánh Vy|Hoàn thành 24 thẻ|Đã nhớ    24,Cần luyện    0|Về tiến độ>T24
T28|Live Quiz|準備 nghĩa là gì?|01 / 10   •   16 câu trả lời|A    Chuẩn bị,B    Nỗ lực,C    Xác nhận|Khóa và hiện kết quả>T29|Kết thúc phiên>T31
T29|Kết quả câu 01|88% đúng|Đã khóa đáp án   /   16 người|A    Chuẩn bị     14,B    Nỗ lực     1,C    Xác nhận     1|Câu tiếp theo>T30|Kết thúc phiên>T31
T30|Live Quiz|確認 nghĩa là gì?|02 / 10   •   16 câu trả lời|A    Nỗ lực,B    Xác nhận,C    Chuẩn bị|Khóa và hiện kết quả>T33|Kết thúc phiên>T31
T31|Kết thúc phiên?|16 người tham gia|Các câu chưa mở sẽ được bỏ qua|Kết quả đã nhận sẽ được giữ lại|Xác nhận kết thúc>T32|Tiếp tục phiên>T30
T32|Báo cáo Live|16 người|Phiên đã kết thúc|Câu 01    14 bạn đúng,Xem tiến độ lớp>T24|Về lớp>T17|Tạo phiên mới>T21
T33|Kết quả câu 02|75% đúng|Đáp án B   /   16 người|A    Nỗ lực     2,B    Xác nhận     12,C    Chuẩn bị     2|Kết thúc phiên mẫu>T31
A01|Mời thành viên|Học viện Sakura|Kiểm tra email và vai trò|Email    an@example.org,Vai trò    Giáo viên|Gửi lời mời>A02|Hủy>7
A02|Đã gửi lời mời|Chờ phản hồi|an@example.org|Vai trò    Giáo viên|Về tổ chức>7
A03|Hồ sơ chỉ đọc|Nguyễn Minh An|HQ–1042   /   Student|Email    a•••@mail.vn,Trạng thái    Hoạt động|Quay lại tra cứu>8
A04|Xác nhận quyền|Nguyễn Minh An|Phạm vi   /   Nền tảng|Giữ lại    Student,Thêm mới    Teacher|Xác nhận cấp quyền>A05|Hủy>9
A05|Đã cập nhật|Nguyễn Minh An|Quyền mới đã được ghi nhận|Student,Teacher|Về phân quyền>9
`.trim().split("\n").map(line=>line.split("|"));
const nodes=new Map(frames.slice(0,12).map((f,i)=>[String(i),f.id]));
const prefix="HQ · ";
function verify(snapshot){
  const all=Object.values(snapshot.data.pagesIndex[page].objects);
  const saved=all.filter(o=>o.type==="frame"&&o.name.startsWith(prefix));
  assert.equal(saved.length,data.length);
  const ids=new Set(all.filter(o=>o.type==="frame").map(o=>o.id));
  const hits=all.filter(o=>o.name.startsWith("HQ tap "));
  assert.equal(hits.length,links.length);
  for(const o of hits)assert(ids.has(o.interactions?.[0]?.destination),o.name);
  console.log(snapshot.revn,saved.length,"boards",hits.length,"verified links");
}
const boards=data.map(([key,title],i)=>{
  const b=pb.board(prefix+key+" · "+title,80+i%6*470,2900+Math.floor(i/6)*940,390,844,"#F3F6FC");
  nodes.set(key,b.frameId);
  return b;
});
const links=[];
function tap(b,x,y,w,h,target){
  assert(nodes.has(target),target);
  assert(x>=0&&x+w<=390&&y>=0&&y+h<=844);
  links.push([b.frameId,target]);
  b.rect(x,y,w,h,{name:"HQ tap "+target,fill:"#FFFFFF",opacity:0.001,r:8});
  const change=pb.changes.at(-1);
  change[change.indexOf("~:obj")+1].push("~:interactions",[tmap({"event-type":tk("click"),"action-type":tk("navigate"),destination:tu(nodes.get(target)),"preserve-scroll":false})]);
}
const nav=[["0","S01","S33"],["3","T01","T17"],["7","9","8"]];
const primary=["S03","S03","S33","T01","T23","T16","T24","A01","A03","A04","S15","T28"];
frames.slice(0,12).forEach((f,i)=>{
  assert.equal(f.x,80+i%4*470);
  assert.equal(f.y,80+Math.floor(i/4)*940);
  const b=new boards[0].constructor(pb,f.id,f.x,f.y,390,844);
  tap(b,44,348,302,50,primary[i]);
  const tabs= i===7?["7","A01","7"]:i===8?["8","8","A03"]:i===9?["9","A04","9"]:nav[[0,0,0,1,1,1,1,2,2,2,0,1][i]];
  tabs.forEach((dest,j)=>tap(b,22+j*116,761,114,46,dest));
  const rows=[["S03","S05","S15"],["S03","S12","S07"],["S33","S12","S21"],["T05","T02","T03"],["T05","T13","T23"],[],["T24","T24","T24"],[],[],[],["S04","S17","S15"],[]];
  rows[i].forEach((dest,j)=>tap(b,22,508+j*66,346,50,dest));
});
data.forEach(([key,title,hero,description,rows,action,alt],i)=>{
  const b=boards[i], student=key.startsWith("S"),teacher=key.startsWith("T");
  const tone=student?"#164CC6":teacher?"#6036AB":"#106456";
  const tint=student?"#E2ECFF":teacher?"#EEE7FF":"#DCF5EB";
  const ink="#142342",muted="#455775";
  const home=student?"0":teacher?"3":key==="A03"?"8":key<"A03"?"7":"9";
  const text=(x,y,str,w,size,color=ink,weight=600,align="left")=>
    b.text(x,y,str,{w,size,color,weight,align,h:Math.ceil(size*1.55)});
  const box=(x,y,w,h,fill,r=16)=>b.rect(x,y,w,h,{fill,r});
  text(22,32,"‹   HQuizlet",134,17,tone,800);
  tap(b,16,20,140,48,home);
  box(211,24,157,36,tint,18);
  text(211,33,(student?"Học sinh":teacher?"Giáo viên":key==="A03"?"Hỗ trợ":"Quản trị")+"   /   "+key,157,12,tone,700,"center");
  text(22,92,title,350,title.length>21?23:26,ink,800);
  const flip=["S03","S04","S05","S17"].includes(key);
  const live=title.includes("Live")||["T28","T30","S30"].includes(key);
  box(22,157,346,202,live?"#202350":tone,24);
  b.circle(302,176,42,{fill:"#FFFFFF",opacity:0.13});
  b.circle(321,185,26,{fill:"#FFFFFF",opacity:0.24});
  text(44,185,flip?"THẺ GHI NHỚ":live?"LIVE    /    N3":student?"TIẾNG NHẬT    /    N3":teacher?"LỚP HỌC    /    N3":"HQUIZLET",254,12,N.white,700);
  text(42,226,hero,306,hero.length<7?38:hero.length>17?22:26,N.white,700);
  text(42,302,description,312,description.length>35?12:14,N.white,500);
  if(flip)tap(b,22,157,346,202,({S03:"S04",S04:"S03",S05:"S17",S17:"S05"})[key]);
  const progress=({S03:.75,S04:.75,S05:19/24,T24:2/3,T25:.75,T27:1,T29:.875,T33:.75,T07:23/24,T11:1})[key];
  if(progress)b.progressBar(24,378,342,7,100*progress,tone,tone);
  rows.split(",").forEach((row,j)=>{
    const [label,dest]=row.split(">"),y=411+j*72;
    box(22,y,346,62,N.white);
    if(dest){
      box(35,y+12,38,38,tint,12);
      text(35,y+22,"0"+(j+1),38,13,tone,700,"center");
      text(86,y+20,label,242,label.length>25?12:14);
      text(334,y+12,"›",24,23,tone);
      tap(b,22,y,346,62,dest);
    }else{
      box(40,y+20,4,22,tint,2);
      text(56,y+20,label,300,label.length>32?12:14);
    }
  });
  [action,alt].forEach((item,j)=>{
    if(!item)return;
    const [label,dest]=item.split(">"),y=682+j*64;
    box(22,y,346,54,j?tint:tone,18);
    text(22,y+16,label,346,15,j?tone:N.white,700,"center");
    tap(b,22,y,346,54,dest);
  });
});
console.log(data.length,"boards",links.length,"links",pb.changes.length,"layers",JSON.stringify(pb.changes).length);
if(frames.some(f=>f.name.startsWith(prefix)))verify(before);
else if(process.argv.includes("--apply")){
  assert.equal(Object.keys(objects).length,323);
  assert(!Object.values(objects).some(o=>o.interactions?.length));
  assert.deepEqual(frames.map(f=>f.name.split(" · ")[0]),["Student","ClassStudent","OrgStudent","Teacher","ClassTeacher","ClassOwner","OrgTeacher","OrgAdmin","PlatformSupport","PlatformAdmin","Student","ClassTeacher"]);
  for(const f of frames)assert(Object.values(objects).some(o=>o.frameId===f.id&&o.name.startsWith("BtnPrimary/")&&o.x===f.x+44&&o.y===f.y+348));
  assert.equal(frames.length,12);
  assert.equal((await current()).revn,before.revn);
  await updateFile(cookie,file,before.revn,before.vern??0,pb.changes);
  const after=await current();
  assert.deepEqual(after.data.pages,before.data.pages);
  verify(after);
}
