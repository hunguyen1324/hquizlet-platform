// Existing file only. Default to an offline preview.
import { randomUUID } from "node:crypto";
import { BASE, EMAIL, PASSWORD, N, rpcJson, updateFile, PageBuilder, tmap, tk, tu } from "./neu-builder.mjs";

const team = "9974c212-19f7-8047-8009-2d18c391e30c";
const project = "9974c212-19f7-8047-8009-2d18c3a1a276";
const id = "c66179ad-bb09-80e3-8009-2e8b63a86850";
const name = "06 · Hành trình theo vai trò";
const screens = [
  ["Student","Ôn tập hôm nay","Tiếng Nhật N3","12 thẻ đến hạn","8 trong 20 thẻ đã ôn","Tiếp tục ôn","Tiếp theo","Động từ bất quy tắc|6 thẻ","Tính từ đuôi i|4 thẻ","Mẫu câu so sánh|2 thẻ",40],
  ["ClassStudent","Bài của lớp","N3 · Nhóm A","Chương 4","Đã học 18 trong 24 thẻ","Học 6 thẻ còn lại","Tài liệu lớp","Thẻ từ vựng|Đang học","Video hội thoại|08 phút","Bài luyện tập|10 câu",75],
  ["OrgStudent","Lớp của tôi","Học viện Sakura","N3 · Nhóm A","Buổi gần nhất  •  Đọc hiểu","Vào lớp","Các lớp đã tham gia","Đọc hiểu N3|Nhóm A","Hội thoại|Nhóm B","Luyện nghe|Nhóm C"],
  ["Teacher","Kho học liệu","Không gian cá nhân","Soạn học phần","Nhập bảng tính hoặc tạo từng thẻ","Tạo học phần","Gần đây","Ngữ pháp N3|32 thẻ","Kanji cơ bản|56 thẻ","Đọc hiểu|14 thẻ"],
  ["ClassTeacher","Giao học phần","N3 · Nhóm A","Từ vựng bài 04","24 thẻ  •  18 học viên","Giao cho lớp","Kiểm tra trước khi giao","Học phần|Bài 04","Lớp nhận|N3 A","Đã giao trước đó|Chưa"],
  ["ClassOwner","Thành viên","N3 · Nhóm A","20 thành viên","18 học viên và 2 giáo viên","Quản lý lời mời","Danh sách thành viên","Minh Anh|Chủ lớp","Quang Huy|Giáo viên","Thanh Hà|Học viên"],
  ["OrgTeacher","Tiến độ các lớp","Học viện Sakura","N3 · Nhóm B","6 học viên chưa bắt đầu bài 04","Xem tiến độ lớp","Đã bắt đầu bài 04","Nhóm B|12 / 18","Nhóm A|16 / 18","Nhóm C|18 / 18",67],
  ["OrgAdmin","Tổ chức","Học viện Sakura","Mời thành viên","Chọn vai trò trước khi gửi lời mời","Tạo lời mời","Thành viên theo vai trò","Quản trị viên|2","Giáo viên|12","Học viên|216"],
  ["PlatformSupport","Tra cứu tài khoản","Hỗ trợ  /  Chỉ đọc","Nguyễn Minh An","Mã người dùng  •  HQ–1042","Xem hồ sơ","Thông tin được phép xem","Trạng thái|Hoạt động","Vai trò|Student","Email|a•••@mail.vn"],
  ["PlatformAdmin","Phân quyền","Quản trị  /  IAM","Kiểm tra thay đổi","Minh An  •  Thêm quyền giảng dạy","Xem lại quyền","Phạm vi áp dụng","Vai trò hiện tại|Student","Vai trò bổ sung|Teacher","Phạm vi|Nền tảng"],
  ["Student","Kết quả ôn tập","Tiếng Nhật N3","Nhớ 17 / 20 thẻ","Còn 3 thẻ cần luyện thêm","Ôn lại 3 thẻ","Thẻ cần luyện","準備|Chuẩn bị","確認|Xác nhận","努力|Nỗ lực",85],
  ["ClassTeacher","Phòng chờ","N3 · Live Quiz","16 / 18 đã vào","Mã phòng  •  482 631","Bắt đầu quiz","Người tham gia","Minh An|Sẵn sàng","Thanh Hà|Sẵn sàng","Khánh Vy|Sẵn sàng",89]
];

const page = randomUUID();
const pb = new PageBuilder(page);
screens.forEach(([role,title,scope,hero,summary,cta,list,...rows],i)=>{
  const b = pb.board(`${role} · ${title}`,80+i%4*470,80+Math.floor(i/4)*940,390,844);
  const label=(x,y,s,size,w,color=N.ink,weight=600,align="left")=>
    b.text(x,y,s,{size,w,color,weight,align,h:Math.ceil(size*1.55)});
  const accent=i<3||i===10?N.primaryDeep:i<8||i===11?"#5A399D":"#126452";
  label(24,32,"HQuizlet",19,125,accent,800);
  label(153,36,role,13,212,N.ink2,700,"right");
  label(24,94,scope,14,342,N.ink2);
  label(24,124,title,28,345,N.ink,800);
  b.neuCard(20,192,350,230,{r:24});
  b.rect(44,218,38,5,{fill:accent,r:2});
  label(44,240,hero,22,304,accent,750);
  label(44,278,summary,14,306,N.ink2,500);
  if(rows.length===4)b.progressBar(44,316,302,7,rows.pop(),accent,accent);
  b.neuButton(44,348,302,50,cta);
  label(24,468,list,18,340,N.ink,700);
  rows.forEach((row,j)=>{
    const [left,right]=row.split("|"), y=524+j*66;
    label(24,y,left,14,210);
    label(232,y,right,14,134,accent,700,"right");
    b.rect(24,y+42,342,1,{fill:"#CBD3E1"});
  });
  b.rect(16,752,358,64,{fill:N.white,r:22});
  const nav=i===8||i===9?["Tổng quan","Tài khoản","Hồ sơ"]:["Trang chủ","Thư viện","Lớp học"];
  const active=[0,2,2,1,2,2,2,0,1,1,0,2][i];
  nav.forEach((s,j)=>{
    const x=22+j*116;
    if(j===active)b.rect(x,761,114,46,{fill:accent,r:17});
    label(x,774,s,13,114,j===active?N.white:N.ink2,700,"center");
  });
});
console.log(screens.length,"boards,",pb.changes.length,"shapes");
if(process.argv.includes("--apply")||process.argv.includes("--check")){
  if(BASE!=="http://localhost:9010")throw Error("Unexpected Penpot URL");
  const {cookie,ok}=await rpcJson("login-with-password",{email:EMAIL,password:PASSWORD});
  if(!ok||!cookie)throw Error("Login failed");
  async function read(cmd,args){
    const r=await rpcJson(cmd,args,cookie);
    if(!r.ok)throw Error(cmd);
    return r.data;
  }
  const projects=await read("get-projects",{"team-id":team});
  if(!projects.some(p=>p.id===project&&p.name==="HQuizlet Platform"))throw Error("Project mismatch");
  const files=await read("get-project-files",{"project-id":project});
  if(!files.some(f=>f.id===id&&f.name==="HQuizlet v2 · Soft UI (CodePen Redesign)"))throw Error("File mismatch");
  const before=await read("get-file",{id});
  let target=Object.values(before.data.pagesIndex).find(p=>p.name===name);
  if(!target&&process.argv.includes("--apply")){
    if(before.revn!==9||before.data.pages.length!==6)throw Error("Review latest revision first");
    await updateFile(cookie,id,before.revn,before.vern??0,[tmap({type:tk("add-page"),id:tu(page),name}),...pb.changes]);
    const after=await read("get-file",{id});
    if(!before.data.pages.every(pid=>after.data.pages.includes(pid)))throw Error("Missing page");
    target=after.data.pagesIndex[page];
  }
  if(target){
    const original=new Set(Object.values(target.objects).filter(o=>o.type==="frame"&&screens.some(([role,title])=>o.name===role+" · "+title)).map(o=>o.id));
    const n=Object.values(target.objects).filter(o=>original.has(o.id)||(original.has(o.frameId)&&!o.name.startsWith("HQ tap "))).length;
    console.log(target.id,n,"saved shapes");
    if(n!==pb.changes.length)throw Error("Check existing page manually");
  }else console.log("Current revision",before.revn);
}
