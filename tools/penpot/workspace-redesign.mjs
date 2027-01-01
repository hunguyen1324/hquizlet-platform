// Desktop layouts by task. Existing IDs are preserved, new study states append on page 05.
import {frames,changes,checks,screen,white,ink,muted,line,blue,mint,purple,bg} from "./study-studio.mjs";
import {ids,before,current,file,cookie,updateFile} from "./desktop-journeys.mjs";
import {PageBuilder,linGrad,tmap,tu,tk} from "./neu-builder.mjs";
import assert from "node:assert/strict";
const version="Workspace 3 / ",violet="#7146BD",orange="#A34E14",rose="#A62D4B";
const extra={read:"Đọc hiểu N3",plain:"Tắt Furigana",grammar:"Phân tích ngữ pháp",ai:"Trợ lý đọc hiểu",answerA:"Chọn đáp án",graded:"Chữa bài",vocab:"Từ vựng theo bài",shadow:"Luyện nói",dictate:"Chép chính tả",lookup:"Tra từ trong video",readingList:"Bài đọc tiếng Nhật",pause:"Dừng video",manga:"Truyện song ngữ",answerB:"Đáp án B",answerC:"Đáp án C",answerD:"Đáp án D",q2A:"Câu 2 A",q2B:"Câu 2 B",q2C:"Câu 2 C",q2D:"Câu 2 D",graded2:"Chữa câu 2"};
for(const [i,[key,label]] of Object.entries(extra).entries()){
 if(frames[5].some(o=>o.name.startsWith(key+" ·")))continue;
 const pb=new PageBuilder(ids[5]),name=key+" · "+label;
 const b=pb.board(name,80+i%4*1540,9860+Math.floor(i/4)*1060,1440,960);
 frames[5].push({id:b.frameId,name,x:b.ox,y:b.oy,width:1440,height:960,shapes:[]});
 changes.push(...pb.changes);
}
const done=[];
const root="00000000-0000-0000-0000-000000000000";
function build(p,keys,fn){
 for(const k of keys.split(" "))screen(p,k,u=>{
  done.push([p,k]);
  const {box,text,mid,icon,hit,button}=u;
  function pill(x,y,w,s,c=blue,fill="#E9EEFF"){box(x,y,w,32,fill,9);mid(x,y+6,s,w,13,c)}
  function row(x,y,w,s,d,target,symbol="book-open"){
    box(x,y,w,72,white,12,line);icon(symbol,x+20,y+24,23);
    text(x+60,y+23,s,w-310,16,ink,700);text(x+w-237,y+24,d,185,14,muted,550,"right");
    if(target){icon("chevron-right",x+w-38,y+26,18,muted);hit(x,y,w,72,target)}
  }
  function field(x,y,w,l,v){
    text(x,y,l,w,14,muted);box(x,y+30,w,54,white,11,"#C6D0E3");text(x+18,y+45,v,w-30,16,ink,500);
  }
  function top(title,subtitle,idx){
    u.header(idx);text(84,131,title,880,32,ink,800);text(86,187,subtitle,990,16,muted,500);
  }
  function nav(selected){
    box(0,0,1440,78,white,0);icon("layers",45,24,28);text(85,21,"HQuizlet",195,24,blue,800);hit(35,12,210,50,"2/02");
    [["Video","13"],["Bài đọc","readingList"],["Truyện","manga"],["Thư viện","3/04"]].forEach(([s,t],i)=>{
     const x=348+i*165;mid(x,27,s,150,16,i===selected?violet:muted);if(i===selected)box(x+28,74,94,4,violet,2);hit(x,10,150,62,t);
    });
    button(1140,14,245,"Từ vựng đã lưu","saved",white,ink,"bookmark");
  }
  fn(k,{...u,pill,row,top,field,nav});
 },version);
}
build(5,"13 video shadow dictate lookup pause",(k,{b,box,text,mid,button,icon,hit,nav,bar,pill})=>{
 nav(0);
 const practice=k==="shadow"||k==="dictate",paused=k==="pause";
 text(55,112,"Hội thoại tại nhà ga",740,29,ink,800);pill(424,118,68,"N3",violet,"#EFE8FF");
 text(56,160,"Tiếng Nhật giao tiếp    /    Bài 04    /    08:12",740,15,muted);
 // Editable illustration of a Japanese railway platform and city at dusk.
 b.rect(55,212,785,438,{gradient:linGrad("#728ACB","#FFCEAE",0,0,0,1),r:20});
 b.circle(576,260,118,{fill:"#FFE8B8"});
 for(let i=0;i<17;i++){
  const x=56+i*46,h=38+i*43%104;
  box(x,504-h,46,h,i%3?"#586891":"#465980",0);
  for(let j=0;j<3;j++)box(x+7+11*j,518-h,6,9,"#FFDFA3",1);
 }
 box(55,470,785,140,"#354462",0);
 box(55,484,785,7,"#F6BE60",0);
 box(55,244,396,24,"#243655",0);box(96,264,13,222,"#243655",0);
 box(158,264,6,31,ink,0);box(354,264,6,31,ink,0);
 box(128,290,266,87,white,4);box(128,348,266,10,mint,0);
 mid(128,299,"新 宿    →    渋 谷",266,22);mid(128,359,"SHINJUKU                       SHIBUYA",266,10);
 box(438,401,402,100,"#F7F8FB",12);box(438,470,402,12,"#229883",0);
 for(let i=0;i<5;i++)box(450+79*i,417,62,41,"#334568",5);
 mid(65,517,"渋谷行きの電車は何番線ですか。",765,23,white);
 mid(65,558,"Tàu đi Shibuya ở đường ray số mấy?",765,16,"#E5E9FD",500);
 box(55,590,785,60,"#19233C",12);icon(paused?"play":"pause",78,610,20,white);hit(65,595,55,48,paused?"13":"pause");
 text(124,611,"02:15 / 08:12",150,14,white);bar(266,617,396,.275,"#8A79FF");text(691,609,"1.0×",72,15,white);icon("volume-2",770,607,24,white);
 [["Phụ đề","13"],["Shadowing","shadow"],["Chép chính tả","dictate"]].forEach(([s,t],i)=>button(55+264*i,680,252,s,t,k===t||!practice&&!i?violet:white,k===t||!practice&&!i?white:ink));
 box(55,752,785,158,white,16,line);
 text(80,779,"Từ trong câu",380,18,ink,750);
 ["渋谷    Shibuya","電車    Tàu điện","何番線    Đường ray số mấy"].forEach((s,i)=>{pill(80+i*223,838,i===2?270:204,s,violet,"#F1ECFF");hit(80+i*223,832,204,44,"lookup")});
 box(870,112,516,798,white,22,line);
 text(901,146,practice?k==="shadow"?"Luyện nói theo câu":"Nghe và chép lại":k==="lookup"?"Tra từ trong câu":"Phụ đề song ngữ",447,23,ink,750);
 if(practice||k==="lookup"){
  pill(904,211,155,"02:15 – 02:20");
  text(903,289,k==="lookup"?"電車    でんしゃ":"渋谷行きの電車は何番線ですか。",465,22);
  text(903,349,k==="lookup"?"Danh từ   •   Tàu điện":"Nghe lại câu này trước khi luyện tập.",440,16,muted);
  if(k==="shadow"){
   for(let i=0;i<64;i++){const h=9+Math.round(Math.abs(Math.sin(i*.43)*Math.cos(i*.15))*97);box(907+i*7,495-h/2,4,h,violet,2)}
   button(910,621,430,"Nghe lại câu mẫu","13",violet,white,"volume-2");
  }else{
   box(903,427,449,113,bg,14);text(923,461,k==="lookup"?"電車に乗る    •    Lên tàu điện":"渋谷行きの＿＿は何番線ですか。",418,18);
   button(908,621,430,k==="lookup"?"Lưu từ vào bộ thẻ":"Xem đáp án",k==="lookup"?"saved":"lookup",violet);
  }
  button(908,818,430,"Trở lại phụ đề","13",white,ink);return;
 }
 [["02:07","すみません。","Xin lỗi, cho tôi hỏi."],["02:15","渋谷行きの電車は何番線ですか。","Tàu đi Shibuya ở đường ray số mấy?"],["02:21","十四番線です。","Đường ray số 14."],["02:25","この階段を上ってください。","Bạn đi lên cầu thang này nhé."],["02:31","ありがとうございます。","Cảm ơn bạn."]].forEach(([t,j,v],i)=>{
  const y=206+i*120;if(i===1)box(886,y,484,112,"#F1EDFF",12);
  text(903,y+9,t,100,13,violet,700);text(903,y+36,j,451,18);text(903,y+72,v,451,15,muted,500);
  hit(889,y,480,111,i===1?"lookup":"pause");
 });
 button(905,829,440,"Tra từ đang nghe","lookup",violet,white,"search");
});
const terms=[["駅","えき","Nhà ga","N5"],["電車","でんしゃ","Tàu điện","N5"],["通勤","つうきん","Đi làm","N3"],["利用","りよう","Sử dụng","N3"],["混雑","こんざつ","Đông đúc","N2"],["減る","へる","Giảm đi","N4"]];
build(5,"read plain ai grammar answerA answerB graded prev next answerC answerD q2A q2B q2C q2D graded2",(k,{box,text,mid,icon,hit,button,pill,nav})=>{
 nav(1);
 const ai=k==="ai",grammar=k==="grammar",fur=k!=="plain";
 text(68,115,"ĐỜI SỐNG    /    TOKYO    /    ĐỌC HIỂU N3",720,14,violet,750);
 text(65,156,"駅の近くに新しい図書館ができました",890,32,ink,750);
 text(68,217,"Bài đọc HQuizlet   •   3 phút đọc   •   Chủ đề giao thông",810,15,muted);
 box(54,265,906,319,white,16,line);
 const lines=[
 [["東京","とうきょう"],["の"],["駅","えき"],["の"],["近","ちか"],["くに、"],["新","あたら"],["しい"],["図書館","としょかん"],["ができました。"]],
 [["通勤","つうきん"],["する"],["人","ひと"],["は、"],["電車","でんしゃ"],["を"],["待","ま"],["つ"],["間","あいだ"],["に"],["本","ほん"],["を"],["読","よ"],["めます。"]],
 [["朝","あさ"],["７時","しちじ"],["から"],["利用","りよう"],["できるので、"],["仕事","しごと"],["の"],["前","まえ"],["にも"],["便利","べんり"],["です。"]],
 [["駅","えき"],["の"],["混雑","こんざつ"],["も"],["少","すこ"],["しずつ"],["減","へ"],["っています。"]]];
 lines.forEach((parts,j)=>{
   let x=80;const y=286+j*59;
   for(const [jp,r] of parts){
    const w=Math.max(jp.length*21,(r||"").length*11)+3;
    if(fur&&r)mid(x,y,r,w,11,muted,500);
    mid(x,y+16,jp,w,20,ink,500);
    if(r){box(x+2,y+45,w-4,2,[violet,mint,blue][j%3],1);hit(x,y,w,49,"vocab")}
    x+=w;
   }
 });
 [["N5","40%","#147153"],["N4","25%",blue],["N3","20%",violet],["N2","10%","#965000"],["N1","5%",rose]].forEach(([s,n,c],i)=>{pill(84+167*i,538,50,s,white,c);text(144+167*i,544,n,86,14)});
 const q2=k==="next"||k.startsWith("q2")||k==="graded2",graded=k.startsWith("graded");
 text(65,622,graded?"Đáp án và giải thích":"Câu hỏi đọc hiểu",550,23,ink,750);
 button(683,607,116,"‹   "+(q2?"2":"1")+" / 2",q2?"read":"next",white,ink);
 button(810,607,150,"Nộp bài",q2?"graded2":"graded",ink);
 text(66,680,q2?"図書館は何時から利用できますか。":"図書館はどこにありますか。",850,21);
 (q2?["朝７時","朝９時","午後５時","午後７時"]:["駅の近く","学校の中","公園の前","会社の中"]).forEach((s,i)=>{
   const x=65+i%2*450,y=735+Math.floor(i/2)*76,on=graded&&i===0||k===(q2?"q2":"answer")+"ABCD"[i];
   box(x,y,433,62,on?"#E9E5FF":white,12,on?violet:line);mid(x+12,y+18,"ABCD"[i],44,17,violet);text(x+70,y+16,s,340,18);
   hit(x,y,433,62,(q2?"q2":"answer")+"ABCD"[i]);
 });
 if(graded)text(66,897,q2?"A đúng. 朝７時から nghĩa là từ 7 giờ sáng.":"A đúng. Cụm 駅の近く nghĩa là gần nhà ga.",885,16,mint);
 box(981,114,410,813,white,19,line);
 button(1000,139,172,"Furigana",fur?"plain":"read",fur?ink:white,fur?white:ink);
 button(1182,139,189,"Ngữ pháp",grammar?"read":"grammar",grammar?violet:white,grammar?white:ink);
 button(1001,207,369,ai?"Về từ vựng":"Giải thích bằng AI",ai?"read":"ai",violet,white,"sparkles");
 if(ai||grammar){
   text(1010,307,ai?"Giải thích câu 2":"Mẫu ngữ pháp",350,23);
   pill(1010,366,230,"Vる + 間に    /    N3");
   ["電車を待つ間に","Trong lúc chờ tàu","間に diễn tả một việc xảy ra","trong khoảng thời gian khác.","Ví dụ","休みの間に本を読みました。","Tôi đã đọc sách trong kỳ nghỉ."].forEach((s,i)=>text(1010,435+i*46,s,357,17,i===0||i===4?ink:muted,i===0||i===4?700:500));
   text(1010,844,ai?"Giải thích AI mẫu · Hãy kiểm tra lại.":"Cấu trúc chỉ thời gian",354,14,muted);
 }else{
   text(1010,293,"Từ vựng trong bài",330,21);
   terms.forEach(([s,r,v,n],i)=>{
    const y=348+i*73;text(1011,y,s,111,19);text(1011,y+28,r,120,13,muted);text(1132,y+9,v,160,15);pill(1294,y+4,62,n);hit(1008,y,350,60,"vocab");
   });
   button(1004,823,365,"Luyện 6 từ","vocab",white,violet,"layers");
 }
});
build(5,"readingList vocab saved manga",(k,{top,row,button,nav,box,text,mid,hit})=>{
 nav(k==="manga"?2:1);
 const vocab=k==="vocab"||k==="saved";
 text(90,135,vocab?k==="saved"?"Từ đã lưu":"Từ vựng theo bài":k==="manga"?"Truyện song ngữ":"Bài đọc tiếng Nhật",930,34,ink,800);
 if(vocab){
  button(890,136,203,"Flashcard","4/08",violet);button(1106,136,232,"Ghép thẻ","4/match",white,ink);
  terms.forEach(([s,r,v,n],i)=>row(90,243+i*94,1240,s+"      "+r+"                    "+v,n,"read"));
  button(90,837,260,"Trở về bài đọc","read",white,ink);
 }else if(k==="manga"){
  box(88,238,1260,602,white,20,line);
  for(let i=0;i<2;i++){
   const x=120+i*610;box(x,267,586,403,i?"#DCE8F3":"#DBD5FF",8);
   for(let j=0;j<9;j++)box(x+j*65,600-j*19,64,70+j*19,ink,0);
   box(x+70,321,430,98,white,40);mid(x+70,352,i?"駅はどこですか。":"すみません。",430,25);
   mid(x,715,i?"Nhà ga ở đâu?":"Xin lỗi, cho tôi hỏi.",580,20);
  }
  button(897,856,450,"Xem video hội thoại","13");
 }else{
  ["N5","N4","N3","N2","N1"].forEach((s,i)=>button(91+i*117,219,103,s,"read",i===2?violet:white,i===2?white:ink));
  row(90,330,1250,"駅の近くに新しい図書館ができました","Đời sống  ·  N3","read");
  row(90,428,1250,"Từ vựng theo bài: Nhà ga và thư viện","6 từ","vocab");
  row(90,526,1250,"Luyện đọc không có Furigana","3 phút","plain");
  row(90,624,1250,"Phân tích cấu trúc câu cùng AI","Ngữ pháp N3","ai");
 }
});
const people=[["Nguyễn Minh Hùng","PlatformAdmin","NH"],["Phạm Thanh Hương","Teacher","PH"],["Nguyễn Thu Hà","Student","TH"],["Lê Đức Minh","Student","LM"],["Tài khoản spam #92","Student","92"]];
build(5,"15 overview u1 u2 u3 u4 u5 assign audit",(k,{b,box,text,mid,button,pill,hit,icon,bar})=>{
 box(0,0,279,960,"#162345",0);
 icon("layers",32,33,30,white);text(75,30,"HQuizlet",190,25,white,800);
 text(34,110,"QUẢN TRỊ HỆ THỐNG",230,13,"#A5BAE9",750);
 const idx=Number(k[1])-1,user=people[idx],active=user?"15":k;
 [["overview","Tổng quan","chart-column"],["15","Người dùng","users"],["assign","Phân quyền","shield-check"],["audit","Nhật ký","timer"]].forEach(([key,l,ic],i)=>{
  const y=151+64*i;if(key===active)box(18,y,241,52,"#344D88",11);
  icon(ic,36,y+15,21,white);text(77,y+14,l,181,16,white);hit(19,y,240,52,key);
 });
 button(23,852,231,"Trang chủ","2/02","#324574",white,"house");
 text(335,55,"Quản trị    /    "+(user?"Người dùng    /    HQ-10"+idx:"HQuizlet"),777,16,muted);
 text(333,115,user?user[0]:({overview:"Tổng quan",assign:"Gán vai trò",audit:"Nhật ký hoạt động","15":"Người dùng"})[k],920,34,ink,800);
 if(user){
   box(333,210,1040,192,white,20,line);b.circle(371,251,104,{fill:"#EBF1FF"});mid(371,284,user[2],104,30,blue);
   text(512,248,user[0],516,26,ink,750);text(513,303,"HQ-10"+idx+"    /    "+user[1],510,17,muted);
   pill(1132,275,177,idx===4?"Đã khóa":"Hoạt động",idx===4?rose:mint,idx===4?"#FBE3E8":"#DCF6ED");
   box(333,433,1040,312,white,20,line);
   [["Vai trò hiện tại",user[1]],["Xác thực",["Google + OTP","Email OTP","Google","Email OTP","Chưa xác thực"][idx]],["Phạm vi","Nền tảng"],["Trạng thái truy cập",idx===4?"Tạm khóa":"Được phép đăng nhập"]].forEach(([a,d],i)=>{
    text(370,468+i*68,a,332,16,muted);text(762,468+i*68,d,540,17);if(i<3)box(370,511+i*68,954,1,line,0);
   });
   button(333,788,273,"Danh sách người dùng","15",white,ink,"arrow-left");
   button(1095,788,278,idx===2?"Kiểm tra quyền":"Xem nhật ký",idx===2?"assign":"audit");return;
 }
 if(k==="assign"){
  box(332,206,1036,624,white,20,line);
  text(377,249,"01     Chọn tài khoản",650,21);text(379,309,"Nguyễn Thu Hà    /    HQ-102",700,18,muted);
  text(377,389,"02     Quyền sẽ thay đổi",650,21);
  ["Student    ·    Giữ quyền học tập","Teacher    ·    Thêm quyền quản lý lớp"].forEach((v,i)=>{box(377,444+i*78,916,62,i?"#EDF1FF":bg,10);icon("check",397,464+i*78,22);text(445,462+i*78,v,736,18)});
  text(379,647,"Phạm vi nền tảng. Thao tác mẫu không thay đổi tài khoản thật.",890,16,muted);
  button(380,735,179,"Hủy","u3",white,ink);button(1005,735,290,"Xác nhận mẫu","audit");return;
 }
 const audit=k==="audit";
 const data=audit?[["09:42","Cấp quyền Teacher","HQ-102"],["09:35","Khóa tài khoản","HQ-104"],["09:18","Đăng nhập quản trị","HQ-100"]]:people;
 if(k==="overview"){
  ["5 tài khoản","4 hoạt động","1 đã khóa"].forEach((s,i)=>{box(334+i*351,200,329,103,white,17,line);text(360+i*351,233,s,295,23,ink,750)});
 }else{
  box(333,211,630,56,white,12,line);icon("search",355,229,20,muted);text(397,227,audit?"Lọc theo sự kiện hoặc tài khoản":"Tìm tên hoặc mã tài khoản",510,16,muted,500);
  button(1100,214,270,audit?"Xem người dùng":"Gán vai trò",audit?"15":"assign",blue,white,"shield-check");
 }
 box(333,337,1040,85+data.length*87,white,18,line);
 (audit?["Thời gian","Sự kiện","Tài khoản"]:["Họ và tên","Vai trò","Trạng thái"]).forEach((s,i)=>text([370,785,1085][i],362,s,269,15,muted));
 data.forEach(([n,r,t],i)=>{
   const y=405+87*i;box(356,y,983,1,line,0);
   if(!audit){b.circle(367,y+20,45,{fill:"#E9EFFF"});mid(367,y+33,t,45,14,blue)}
   text(audit?370:431,y+29,n,337,17);text(785,y+29,r,288,16,muted);
   pill(1083,y+26,155,audit?t:i===4?"Đã khóa":"Hoạt động",i===4?rose:mint,i===4?"#FFE9EA":"#E5F7EE");
   icon("chevron-right",1290,y+32,21,muted);hit(353,y,975,84,"u"+(audit?[3,5,1][i]:i+1));
 });
});
build(5,"14 wallet pending",(k,{top,box,text,mid,button,icon,pill,row})=>{
 top("Ví cá nhân","Hồ sơ    /    Lịch sử giao dịch",0);
 if(k==="14"){
  box(84,251,1272,213,"#1F3863",22);text(125,294,"Số dư khả dụng",440,18,"#D5E4FF");text(123,346,"125.000 đ",780,46,white,800);
  button(1010,332,282,"Nạp qua VietQR","wallet",white,blue,"wallet");
  text(86,521,"Giao dịch gần đây",631,24);
  row(84,590,1272,"Nạp tiền     ·     Đang xử lý","50.000 đ","pending","timer");
  row(84,677,1272,"Đã nhận tiền     ·     12/12","+ 100.000 đ",null,"check");
  button(84,824,206,"Đăng xuất","1/01a",white,ink);return;
 }
 const wait=k==="pending";
 box(315,216,810,662,white,22,line);
 icon(wait?"timer":"wallet",697,255,46,wait?orange:blue);
 mid(351,331,wait?"Đang chờ xác nhận":"Xem trước giao dịch",738,27);
 mid(351,397,"50.000 đ",738,40,ink,800);
 [["Phương thức","VietQR"],["Mã tham chiếu","HQ-DEMO-0412"],["Trạng thái",wait?"Chưa cập nhật số dư":"Chưa gửi yêu cầu"]].forEach(([s,v],i)=>{
  text(377,508+60*i,s,252,16,muted);text(660,508+60*i,v,395,16,ink,650,"right");box(377,546+60*i,675,1,line,0);
 });
 mid(352,702,wait?"Không cần gửi lại yêu cầu.":"Mô phỏng giao dịch, không chuyển tiền thật.",735,15,muted);
 button(376,775,wait?686:230,"Về ví","14",wait?blue:white,wait?white:ink);if(!wait)button(632,775,428,"Xem trạng thái mẫu","pending");
});
build(3,"04 05 06 alpha fav sort",(k,{top,button,box,text,mid,pill,hit,icon,bar})=>{
 const folders=k==="05",sorting=k==="sort";
 top(k==="06"?"Tiếng Nhật N3":"Thư viện của tôi",folders?"Sắp xếp học liệu theo chủ đề":"Tiếng Nhật   /   Các học phần đã lưu",1);
 button(1060,136,290,folders?"Tạo thư mục":"Tạo học phần",folders?"folder":"07",blue,white,"plus");
 [["Học phần","04"],["Thư mục","05"],["Yêu thích","fav"]].forEach(([s,t],i)=>button(85+i*187,252,173,s,t,k===t?ink:white,k===t?white:ink));
 if(k==="06"){
  button(742,252,170,"Thêm bài","add");button(930,252,180,"Liên kết","share",white,ink);button(1128,252,220,"Sửa thư mục","edit",white,ink);
 }else button(1072,252,278,k==="alpha"?"Tên A đến Z":"Sắp xếp","sort",white,ink,"list");
 const rows=folders?["Tiếng Nhật N3","Luyện nghe","Từ vựng","Thi thử"]:["Kanji N3","Luyện thi JLPT","Từ vựng N3","Đọc hiểu","Ngữ pháp","Hội thoại"];
 const order=k==="alpha"?[5,0,1,4,2,3]:rows.map((_,i)=>i);
 order.slice(0,k==="fav"?2:6).forEach((i,j)=>{
  const x=85+j%3*431,y=352+Math.floor(j/3)*248;
  const c=[blue,mint,violet][i%3];
  box(x,y,402,219,white,18,line);
  icon(folders?"folder":["layers","notebook-pen","book","book-open","pen-line","video"][i],x+27,y+26,32,c);
  pill(x+267,y+23,106,folders?"Thư mục":i===1?"45 câu":"N3",c);
  text(x+27,y+82,rows[i],350,23);text(x+27,y+130,folders?"Xem học phần":"Đã học "+(68-i*5)+"%",332,15,muted);
  if(!folders)bar(x+27,y+179,346,.68-i*.05,c);
  hit(x,y,402,219,folders?"06":["4/08","4/09","4/08","5/read","5/grammar","5/13"][i]);
 });
 if(sorting){
  box(1050,313,310,185,white,16,line);
  ["Mới nhất","Tên A đến Z","Yêu thích"].forEach((s,i)=>{text(1080,334+i*53,s,245,16);hit(1058,327+i*53,294,44,["04","alpha","fav"][i])});
 }
});
build(3,"07 template import card publish",(k,{top,button,box,text,field,pill,hit,icon})=>{
 const excel=k==="template"||k==="import";
 top(excel?"Nhập bảng tính":k==="publish"?"Kiểm tra trước khi đăng":"Soạn học phần","Thư viện    /    Kanji N3   •   Bản nháp",1);
 button(1115,135,233,k==="publish"?"Xuất bản":excel?"Kiểm tra tệp":"Xem trước",k==="publish"?"published":excel?"import":"publish");
 button(861,135,226,excel?"Nhập thủ công":"Nhập Excel",excel?"07":"template",white,ink,"inbox");
 box(85,254,1268,565,white,20,line);
 if(excel){
  text(118,288,"kanji-n3.xlsx",500,24);pill(975,290,320,k==="import"?"1 dòng thiếu nghĩa":"Bản xem trước tệp mẫu",orange,"#FFF1D6");
  [["Dòng","Thuật ngữ","Nghĩa tiếng Việt","Kết quả"],["10","電車","Tàu điện","Hợp lệ"],["11","駅","Nhà ga","Hợp lệ"],["12","努力",k==="import"?"Chưa nhập":"Nỗ lực",k==="import"?"Sửa dòng":"Hợp lệ"]].forEach((r,i)=>{
   box(115,368+i*84,1205,72,i===3&&k==="import"?"#FFF3E5":bg,10);
   r.forEach((s,j)=>text([141,333,668,1107][j],389+i*84,s,210,17,i?ink:muted));});
  button(990,739,309,k==="import"?"Sửa dòng 12":"Nhập dữ liệu",k==="import"?"card":"import");return;
 }
 field(121,286,805,"Tên học phần","Kanji N3");field(950,286,360,"Ngôn ngữ","Nhật → Việt");
 [["挑戦","Thử thách"],["確認","Xác nhận"],["努力","Nỗ lực"]].forEach(([a,d],i)=>{
  const y=414+i*118;text(122,y+44,String(i+1),54,20,muted);field(183,y,527,"Thuật ngữ",a);field(740,y,565,"Định nghĩa",d);
 });
 button(87,854,240,"Thêm thẻ","card",white,ink,"plus");button(1099,854,246,"Về thư viện","04",white,ink);
});
build(2,"02 03 teacher",(k,{top,box,text,button,icon,row,bar,hit})=>{
 const teacher=k==="teacher",review=k==="03";
 top(teacher?"Góc giảng dạy":review?"Ôn tập thông minh":"Chào bạn, Minh An!",teacher?"N3   /   Lịch dạy và bài cần xem":"Kế hoạch hôm nay   /   Tiếng Nhật N3",review?2:0);
 button(1040,134,309,teacher?"Về trang học":"Góc giáo viên",teacher?"02":"teacher",white,ink,"school");
 box(85,248,825,253,"#243E92",23);
 text(125,292,teacher?"LỚP N3 BUỔI SÁNG":"TIẾP TỤC HỌC",730,14,"#C6DBFF",750);
 text(125,331,teacher?"12 / 18 đã nộp bài":"Kanji N3   ·   24 thẻ",740,34,white,800);
 button(126,414,246,teacher?"Xem tiến độ":"Ôn ngay",teacher?"5/progress":"learn",white,blue);
 button(396,414,227,teacher?"Giao bài":"Quiz nhanh",teacher?"assign":"quiz","#3E5CB2");
 box(938,248,415,253,white,20,line);text(971,287,"Truy cập nhanh",345,21);
 [["Hồ sơ và ví","5/14"],["Quản trị hệ thống","5/15"],["Đăng xuất","1/01a"]].forEach(([s,t],i)=>{text(971,346+i*44,s,300,16,blue);icon("chevron-right",1291,345+i*44,20);hit(966,338+i*44,344,42,t)});
 text(85,540,review?"Từ vựng cần luyện":"Khám phá",555,24);
 const list=teacher?[["Lớp tôi dạy","5/teacher"],["Soạn học phần","3/07"],["Mở Live Quiz","5/host"],["Tạo lớp học","5/create"]]:review?[["Thẻ hay sai","wrong"],["Tạo bộ thẻ","draft"],["Thử thách","flip"],["Lượt ôn kế tiếp","next"]]:[["Video song ngữ","5/13"],["Bài đọc tiếng Nhật · AI","5/readingList"],["Truyện song ngữ","5/manga"],["Học phần gần đây","3/04"]];
 list.forEach(([s,t],i)=>row(85+i%2*644,603+Math.floor(i/2)*99,622,s,"Mở",t,["video","book-open","layers","library"][i]));
 button(86,830,270,"Tạo mới","create",white,ink,"plus");button(375,830,270,"Luyện thi JLPT","4/09",white,ink,"notebook-pen");
});
const forms=[
 "1 forgot|Quên mật khẩu|Email,an@example.org|Gửi hướng dẫn,sent|01a",
 "1 register|Đăng ký giáo viên|Họ và tên,Minh Anh;Email,anh@example.org;Mật khẩu,••••••••••|Gửi mã xác thực,otp|01b",
 "1 otp|Xác thực tài khoản|Mã gửi đến anh@example.org,4    8    2    6    3    1|Xác nhận,2/02|register",
 "0 login|Kiểm tra email|Email,an@   ·   Còn thiếu tên miền;Mật khẩu,••••••••|Thử lại,00b|00b",
 "2 draft|Tạo thẻ cá nhân|Tiếng Nhật,挑戦;Tiếng Việt,Thử thách|Lưu và học,learn|02",
 "2 assign|Giao lượt ôn|Tên học phần,Kanji N3;Lớp nhận,N3 buổi sáng;Số lượng,24 thẻ|Giao cho lớp,assigned|teacher",
 "3 folder|Tạo thư mục|Tên thư mục,Tiếng Nhật N3;Quyền truy cập,Chỉ mình tôi|Tạo thư mục,06|05",
 "3 edit|Sửa thư mục|Tên thư mục,Tiếng Nhật N3;Ghi chú,Luyện thi tháng 12|Lưu thay đổi,06|06",
 "3 share|Chia sẻ thư mục|Liên kết,hquizlet.local/folders/n3;Quyền xem,Thành viên được mời|Sao chép,copied|06",
 "4 share|Chia sẻ học phần|Liên kết,hquizlet.local/sets/n3;Quyền xem,Thành viên lớp|Sao chép,copied|08",
 "4 edit|Sửa thẻ|Thuật ngữ,挑戦;Nghĩa,Thử thách;Ví dụ,新しいことに挑戦する。|Lưu,08|08",
 "5 join|Tham gia lớp|Mã mời,N3A482;Tên lớp,N3 buổi sáng|Xác nhận,12|11",
 "5 create|Tạo lớp mới|Tên lớp,JLPT N3;Môn học,Tiếng Nhật;Hiển thị,Chỉ người được mời|Tạo lớp,teacher|teacher",
 "5 invite|Mời học viên|Mã lớp,N3A482;Lớp,N3 buổi sáng|Sao chép mã,copy|teacher"
];
for(const spec of forms){
 const [id,title,fields,cta,back]=spec.split("|"),[p,k]=id.split(" ");
 build(+p,k,(_, {box,text,mid,button,field,icon,hit})=>{
   icon("layers",62,44,31);text(107,42,"HQuizlet",260,24,blue,800);
   box(340,133,760,656,white,24,line);
   text(404,196,title,639,31,ink,800);
   fields.split(";").forEach((r,i)=>field(405,298+i*115,627,...r.split(",")));
   button(405,668,185,"Quay lại",back,white,ink);button(610,668,422,...cta.split(","));
 });
}
const lists=[
 "0 google|Tiếp tục với Google|Tài khoản mẫu|Minh An,00b;Quay lại,00b",
 "1 google|Chọn tài khoản|Tiếp tục với Google   /   Bản mô phỏng|Minh An · an@example.org,2/02;Quay lại đăng nhập,01a",
 "2 create|Tạo mới|Chọn loại học liệu|Học phần,3/07;Thẻ cá nhân,draft;Bộ từ hay sai,wrong;Bài tập lớp,assign",
 "2 wrong|Cần ôn lại|Ba từ cần luyện|挑戦    Thử thách,flip;確認    Xác nhận,next;努力    Nỗ lực,4/write",
 "3 add|Thêm vào thư mục|Tiếng Nhật N3|Kanji N3,06;Từ vựng bài 4,06;Luyện thi,06",
 "4 folder|Thư mục N3|Chọn chế độ học|Thẻ ghi nhớ,08;Luyện thi,09;Tham gia Live Quiz,join",
 "4 flag|Câu đánh dấu|Xem lại trước khi nộp|Câu 13,q13;Câu 14,09;Câu 15,q15",
 "5 new|Hoạt động mới|Dành cho giáo viên|Tạo lớp học,create;Tạo Live Quiz,host;Giao bài,assignWork"
];
for(const spec of lists){
 const [id,t,s,data]=spec.split("|"),[p,k]=id.split(" ");
 build(+p,k,(_, {top,row,button})=>{
  top(t,s,1);data.split(";").forEach((v,i)=>{const [l,to]=v.split(",");row(85,271+i*104,1258,l,"Chọn",to,k==="google"?"user":"layers")});
  button(86,739,235,"Quay lại",["00b","01a","02","06","09","11"][+p],white,ink);
 });
}
const messages=[
 "0 create|Đang lưu học phần|18 trong 20 thẻ đã lưu|Thử lại,done|00b",
 "0 delete|Xóa bộ thẻ?|Kanji N3 · 24 thẻ. Không thể hoàn tác.|Xác nhận xóa,done|00b",
 "0 done|Đã hoàn tất|Thư viện đã được cập nhật.|Về thư viện UI,00b",
 "1 sent|Kiểm tra hộp thư|Nếu tài khoản tồn tại bạn sẽ nhận được hướng dẫn.|Đăng nhập,01a|forgot",
 "2 assigned|Đã giao lượt ôn|18 học viên · N3 buổi sáng|Xem tiến độ,5/progress",
 "3 copied|Đã sao chép liên kết|Chỉ người được mời mới xem được thư mục.|Về thư mục,06",
 "3 published|Đã xuất bản|Học phần Kanji N3 đã có trong lớp.|Xem lớp,5/teacher|04",
 "4 copied|Đã sao chép|Quyền truy cập học phần vẫn giữ nguyên.|Về học phần,08",
 "4 exit|Thoát bài thi?|Bạn còn 31 câu chưa trả lời.|Thoát,folder|09",
 "4 submit|Nộp bài thi?|Đã làm 14 / 45 câu. Bạn không thể sửa sau khi nộp.|Xác nhận nộp,result|09",
 "4 result|Đã nộp bài|14 câu đã trả lời · 31 câu bỏ trống · Chờ công bố điểm|Về học phần,08",
 "4 save|Đã lưu mẫu câu|わけにはいかない   /   Không thể làm vì trách nhiệm.|Tiếp tục thi,09",
 "4 end|Kết thúc phiên?|16 người đang tham gia. Kết quả đã gửi được giữ lại.|Kết thúc,report|10",
 "5 copy|Đã sao chép mã lớp|N3A482 · Chỉ gửi cho thành viên lớp.|Về lớp,teacher"
];
for(const spec of messages){
 const [id,t,s,a,cancel]=spec.split("|"),[p,k]=id.split(" ");
 build(+p,k,(_, {box,mid,icon,button,bar})=>{
  const ask=t.endsWith("?"),c=ask?rose:mint;
  box(338,185,764,504,white,24,line);box(677,237,86,86,ask?"#FEEDF0":"#E1F7EE",42);
  icon(ask?"shield-check":k==="sent"?"mail":k==="create"?"timer":"check",700,260,40,c);
  mid(364,362,t,712,30);mid(369,433,s,702,17,muted,500);
  if(k==="create"||k==="submit")bar(430,503,580,k==="create"?.9:14/45);
  if(cancel)button(411,569,222,ask?"Hủy":"Quay lại",cancel,white,ink);
  button(cancel?657:482,569,cancel?364:476,...a.split(","),ask?rose:blue);
 });
}
for(const [p,k] of [[0,"learn"],[2,"flip"],[2,"next"],[4,"write"],[4,"match"]]){
 build(p,k,(_, {top,box,text,mid,button,field,hit})=>{
   top(k==="write"?"Luyện viết":k==="match"?"Ghép thẻ":"Thẻ ghi nhớ","Tiếng Nhật N3   /   Từ vựng",2);
   if(k==="match"){
    ["挑戦","確認","努力","Chuẩn bị","Thử thách","準備","Nỗ lực","Xác nhận"].forEach((s,i)=>{
     const x=85+i%4*320,y=295+Math.floor(i/4)*204;
     box(x,y,300,181,white,18,line);mid(x,y+68,s,300,25);hit(x,y,300,181,"known");
    });
   }else{
    box(195,264,1050,420,white,25,line);
    mid(225,358,k==="flip"||k==="write"?"Thử thách":k==="next"?"確認":"挑戦",990,64);
    if(k==="write")field(373,512,690,"Nhập bằng tiếng Nhật","挑戦");
    else mid(235,532,k==="next"?"かくにん":"挑戦    /    ちょうせん",970,24,muted);
    if(k!=="write")hit(195,264,1050,420,k==="next"?"answer":"4/08");
   }
   button(195,745,235,"Trở về",p===0?"00b":"4/08",white,ink);
   button(892,745,353,k==="write"?"Kiểm tra":"Tiếp tục",k==="write"?"known":"4/next");
 });
}
console.log("Screens",done.length,"changes",changes.length,"links",checks.length,"bytes",JSON.stringify(changes).length);
if(changes.length&&process.argv.includes("--apply")){
 assert.equal((await current()).revn,before.revn);
 await updateFile(cookie,file,before.revn,before.vern??0,changes);
}
if(!changes.length||process.argv.includes("--apply")){
 const saved=await current();
 for(const [p,id,target] of checks){
   const l=saved.data.pagesIndex[p].objects[id].interactions[0];
   assert.equal(l.destination||l.url,target);
 }
 for(const id of ids){
  const a=saved.data.pagesIndex[id].objects;
  const list=a[root].shapes.map(k=>a[k]).filter(f=>f.type==="frame"&&!f.hideInViewer);
  for(const f of list){
   const active=f.shapes.map(k=>a[k]).filter(o=>!o.hidden);
   if(f.name.startsWith("UX · "))assert(active.some(o=>o.name.startsWith(version)||o.name.startsWith("Studio 2 /")),f.name);
   for(const o of active.filter(o=>o.name.startsWith("Go / "))){
     const l=o.interactions[0];
     if(l.destination)assert(a[l.destination]&&!a[l.destination].hideInViewer,o.name);
     else{
       const query=new URLSearchParams(l.url.split("?")[1]);
       const q=ids.indexOf(query.get("page-id"));
       assert(frames[q][Number(query.get("index"))],o.name);
     }
     assert(o.y+o.height<=f.y+f.height&&o.x+o.width<=f.x+f.width,o.name);
   }
  }
  console.log(saved.data.pagesIndex[id].name,list.length,"frames");
  if(id===ids[5])console.log(list.map((f,i)=>[i,f.name]).filter(([,n])=>/^(read |ai |readingList |13 |UX · (pending|audit|u1) )/.test(n)));
 }
 console.log("Checked revision",saved.revn);
}
