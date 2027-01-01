// Reuse the linked frame IDs. Preserve original layers underneath each redesign.
import {ids,before,current,file,cookie,updateFile,BASE} from "./desktop-journeys.mjs";
import {content} from "./icon-refresh.mjs";
import {PageBuilder,FrameCtx,tmap,tu,tk,mat,selrect,pts,sh,linGrad} from "./neu-builder.mjs";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
const white="#FFFFFF",ink="#17254B",muted="#546481",line="#DFE5F1",blue="#3654DE",mint="#087760",purple="#6833BD",bg="#F5F7FC";
const changes=[],checks=[],root="00000000-0000-0000-0000-000000000000";
const frames=ids.map(id=>{
 const a=before.data.pagesIndex[id].objects;
 return a[root].shapes.map(k=>a[k]).filter(o=>o.type==="frame"&&!o.hideInViewer);
});
export {frames,changes,checks,screen,white,ink,muted,line,blue,mint,purple,bg};
function screen(p,key,draw,version="Studio 2 / "){
 const board=frames[p].find(f=>f.name.startsWith(key+" ·")||f.name.startsWith("UX · "+key+" ·"));
 assert(board,key);
 const page=ids[p],pb=new PageBuilder(page),b=new FrameCtx(pb,board.id,board.x,board.y,1440,960);
 const mark=version+key;
 const old=before.data.pagesIndex[page].objects;
 if(board.shapes.some(id=>old[id].name===mark))return;
 const links=[];
 for(const id of board.shapes){
   if(old[id].hidden)continue;
   changes.push(tmap({type:tk("mod-obj"),"page-id":tu(page),id:tu(id),operations:[tmap({type:tk("set"),attr:tk("hidden"),val:true})]}));
 }
 function hit(x,y,w,h,k){
   const [q,t]=k.includes("/")?k.split("/"):[String(p),k];
   const index=frames[q].findIndex(f=>f.name.startsWith(t+" ·")||f.name.startsWith("UX · "+t+" ·"));
   assert(index>=0,k);
   const dest=frames[q][index];
   const id=b.rect(x,y,w,h,{name:"Go / "+k,fill:white,opacity:.001,r:4});
   const obj=pb.changes.pop();
   const url=Number(q)===p?null:BASE+"/#/view?file-id="+file+"&page-id="+ids[q]+"&index="+index+"&section=interactions&zoom=fit";
   obj[obj.indexOf("~:obj")+1].push("~:interactions",[tmap({"event-type":tk("click"),...(url?{"action-type":tk("open-url"),url}:{"action-type":tk("navigate"),destination:tu(dest.id),"preserve-scroll":false})})]);
   links.push(obj);checks.push([page,id,url||dest.id]);
 }
 const box=(x,y,w,h,fill=white,r=16,stroke)=>b.rect(x,y,w,h,{fill,r,stroke});
 const text=(x,y,s,w,size=16,color=ink,weight=600,align="left")=>b.text(x,y,s,{w,size,color,weight,align,h:Math.ceil(size*1.55)});
 const mid=(x,y,s,w,size=16,color=ink,weight=700)=>text(x,y,s,w,size,color,weight,"center");
 function icon(name,x,y,s,c=blue){
   const id=tu(randomUUID()),f=tu(board.id),X=x+b.ox,Y=y+b.oy;
   const obj=tmap({id,name:"Lucide / "+name,type:tk("path"),x:X,y:Y,width:s,height:s,rotation:0,selrect:selrect(X,Y,s,s),points:pts(X,Y,s,s),transform:mat(),"transform-inverse":mat(),"frame-id":f,"parent-id":f,content:content(name,X,Y,s),fills:[],strokes:[tmap({"stroke-color":c,"stroke-width":s*.081,"stroke-opacity":1,"stroke-style":tk("solid"),"stroke-alignment":tk("center"),"stroke-cap-start":tk("round"),"stroke-cap-end":tk("round")})]});
   pb.changes.push(tmap({type:tk("add-obj"),"page-id":tu(page),id,"frame-id":f,"parent-id":f,obj}));
 }
 function button(x,y,w,label,target,fill=blue,c=white,symbol){
   box(x,y,w,50,fill,13,fill===white?line:undefined);
   if(symbol)icon(symbol,x+16,y+15,20,c);
   mid(x+(symbol?24:0),y+14,label,w-(symbol?24:0),15,c);
   hit(x,y,w,50,target);
 }
 function header(active){
   box(0,0,1440,86,white,0);box(0,85,1440,1,line,0);
   icon("layers",62,27,32);text(105,24,"HQuizlet",170,25,blue,800);
   [["Trang chủ","2/02"],["Thư viện","3/04"],["Ôn tập","2/03"],["Lớp học","5/11"],["Live Quiz","4/join"]].forEach(([title,k],i)=>{
    const x=318+i*141;
    mid(x,32,title,124,16,active===i?blue:muted);
    if(active===i)box(x+18,81,88,4,blue,2);
    hit(x,12,124,65,k);
   });
   button(1136,18,150,"Tạo mới","3/07",blue,white,"plus");
   b.circle(1310,18,50,{fill:"#E4E9FF"});mid(1310,32,"NH",50,15,blue);hit(1310,18,50,50,"5/14");
 }
 const bar=(x,y,w,n,c=blue)=>{box(x,y,w,8,line,4);box(x,y,Math.max(8,w*n),8,c,4)};
 b.rect(0,0,1440,board.height||960,{fill:bg,r:0,name:mark});
 draw({b,box,text,mid,icon,hit,button,header,bar});
 changes.push(...pb.changes,...links);
}
if(process.argv[1].endsWith("study-studio.mjs")){
for(const [k,term,reading,meaning,n] of [
 ["08","挑戦","ちょうせん","Thử thách",12],["flip","挑戦","ちょうせん","Thử thách",12],
 ["prev","準備","じゅんび","Chuẩn bị",11],["next","確認","かくにん","Xác nhận",13],
 ["known","確認","かくにん","Xác nhận",13],["weak","確認","かくにん","Xác nhận",13],
 ["learn","挑戦","ちょうせん","Thử thách",1],["answer","確認","かくにん","Xác nhận",2]
]){
 const p=["learn","answer"].includes(k)?2:4;
 const back=["flip","answer","prev"].includes(k);
 screen(p,k,({b,box,text,mid,icon,hit,button,header,bar})=>{
   header(2);
   text(142,119,"Thư viện    /    Tiếng Nhật N3",670,15,muted);
   text(142,155,"Kanji N3 · 600 chữ Hán cốt lõi",870,32,ink,800);
   button(1006,148,146,"Chia sẻ","4/share",white,ink,"share-2");
   button(1166,148,132,"Sửa","4/edit",white,ink,"pencil");
   [["layers","Thẻ ghi nhớ","4/08"],["pen-line","Luyện viết","4/write"],["notebook-pen","Kiểm tra","4/09"],["puzzle","Ghép thẻ","4/match"]].forEach(([ic,l,t],i)=>{
    const x=142+i*292;box(x,229,280,62,i?white:"#E5EAFF",15,i?line:"#C5D0FF");icon(ic,x+28,248,24,i?muted:blue);text(x+70,248,l,200,17,i?ink:blue,700);hit(x,229,280,62,t);
   });
   const total=24;
   text(144,325,"LƯỢT ÔN HÔM NAY",235,13,muted,800);
   bar(362,331,810,n/total);
   text(1180,321,n+" / "+total+" thẻ",118,16,ink,700,"right");
   box(199,395,1042,355,"#DFE5F6",28);
   b.rect(142,372,1156,362,{fill:white,r:28,shadows:[sh("drop-shadow","#243976",0,8,25,0,.09)]});
   text(184,410,back?"NGHĨA TIẾNG VIỆT":"THUẬT NGỮ",246,13,muted,750);
   icon("book-open",1226,407,24,blue);
   mid(210,back?480:447,back?meaning:term,1020,back?54:86,ink,750);
   mid(210,588,back?term+"   ·   "+reading:reading,1020,22,muted,500);
   icon("rotate-ccw",590,673,19,muted);text(620,671,"Nhấn vào thẻ để lật mặt",300,16,muted,500);
   hit(142,372,1156,362,back?(k==="answer"?"4/next":"4/08"):n===13?"2/answer":"4/flip");
   button(142,791,168,"Thẻ trước","4/prev",white,ink,"arrow-left");
   button(418,791,241,"Đang học","4/weak","#FFE8DE","#A33F16","rotate-ccw");
   button(681,791,241,"Đã thuộc","4/known","#DDF6EB",mint,"check");
   button(1130,791,168,"Thẻ sau","4/next",white,ink,"arrow-right");
   mid(220,879,k==="weak"?"Đã thêm 挑戦 vào nhóm cần ôn":k==="known"?"Đã ghi nhận 挑戦 là thẻ đã thuộc":"Phân loại thẻ để ôn lại những từ chưa nhớ",1000,16,muted,500);
 });
}
for(const k of ["09","q13","q15","play","10","round","locked","report","wait","live","score","quiz","result","retry"]){
 const p=["live","score"].includes(k)?5:["quiz","result","retry"].includes(k)?2:4;
 const exam=["09","q13","q15"].includes(k),host=["10","round","locked","live","score","report"].includes(k);
 const reveal=["locked","score","report","wait","retry","result"].includes(k);
 const number=exam?({"09":14,q13:13,q15:15})[k]:k==="round"?2:1;
 screen(p,k,({b,box,text,mid,icon,hit,button,bar})=>{
   const dark=!exam,fg=dark?white:ink,sub=dark?"#CEC4FA":muted;
   if(dark)b.rect(0,0,1440,960,{gradient:linGrad("#201549","#382065",0,0,1,1),r:0});
   icon("layers",56,33,31,fg);text(100,31,"HQuizlet",188,23,fg,800);hit(40,14,242,70,"2/02");
   mid(310,35,exam?"Thi thử JLPT N3    /    Ngữ pháp":host?"Giáo viên     •     Mã phòng   842 910":p===2?"Kiểm tra nhanh    /    Kanji N3":"Live Quiz    /    Kanji N3",820,19,fg);
   button(1180,23,200,exam?"Nộp bài":host?"Kết thúc":"Thoát",exam?"submit":host?"4/end":"2/02",exam?blue:"#493275",white,exam?"send":"x");
   box(0,95,1440,2,dark?"#514171":line,0);
   text(76,137,exam?"CÂU "+number+" / 45":host?"CÂU "+number+"   /   10":"CÂU 01   /   10",266,16,sub,750);
   bar(317,144,782,exam?number/45:number/10,dark?"#B596FF":blue);
   icon("timer",1194,133,26,fg);text(1236,133,exam?"34:18":reveal?"Đã đóng":"00:24",155,20,fg);
   const q=exam?({q13:"昨日は雨でした。","09":"明日は大切な会議があるので、遅れる（　　　）。",q15:"明日は休みです。"})[k]:p===2?"挑戦 nghĩa là gì?":"確認 nghĩa là gì?";
   const answers=exam?({"09":["わけにはいかない","ことになる","ようにする","ところだった"],q13:["Hôm qua trời mưa","Ngày mai trời mưa","Hôm nay trời nắng","Hôm qua trời nắng"],q15:["Ngày mai được nghỉ","Hôm qua được nghỉ","Ngày mai đi làm","Hôm nay được nghỉ"]})[k]:[p===2?"Thử thách":"Xác nhận","Chuẩn bị","Nỗ lực","Gặp gỡ"];
   if(k==="report"){
    mid(60,208,"Báo cáo Live Quiz",1320,36,white);
    [["16","Người tham gia"],["75%","Tỉ lệ trả lời đúng"],["4","Cần ôn lại"]].forEach(([v,l],i)=>{
      const x=112+i*420;
      box(x,310,378,180,"#473475",22);
      mid(x,346,v,378,45,white);
      mid(x,424,l,378,17,sub);
    });
    text(118,546,"Phân bố câu trả lời   /   確認",800,24,white);
    [12,3,1,0].forEach((n,i)=>{
      text(120,610+i*52,answers[i],255,18,white);
      box(380,618+i*52,790,12,"#5B468C",6);
      if(n)box(380,618+i*52,790*n/16,12,i?"#E5A6C5":"#56D9BA",6);
      text(1200,608+i*52,n+" lượt",132,17,white);
    });
    button(552,849,336,"Về lớp học","5/teacher",white,purple);
    return;
   }
   if(exam){
    box(72,204,900,622,white,24,line);
    text(117,247,number===14?"Chọn cụm từ điền vào chỗ trống":"Chọn bản dịch phù hợp",650,18,muted);
    text(117,313,q,822,26,ink,700);
    answers.forEach((label,i)=>{
      const y=416+i*90;
      box(116,y,810,72,i?bg:"#EDF1FF",14,i?line:blue);
      b.circle(138,y+14,44,{fill:i?white:blue});mid(138,y+25,"ABCD"[i],44,16,i?ink:white);
      text(206,y+21,label,680,19,ink,600);
      hit(116,y,810,72,number===13?"09":number===14?"q15":"submit");
    });
    box(1000,204,370,622,white,24,line);
    text(1034,242,"Bảng câu hỏi",295,23,ink,750);
    text(1034,286,"14 đã làm   ·   2 đánh dấu",310,15,muted);
    for(let j=1;j<=45;j++){
      const x=1034+(j-1)%5*63,y=342+Math.floor((j-1)/5)*50;
      box(x,y,50,38,j===number?blue:[3,9].includes(j)?"#FFF0CE":j<=14?"#E3F5F0":bg,9);
      mid(x,y+8,String(j),50,15,j===number?white:j<=14?mint:muted);
      if(j>=13&&j<=15)hit(x,y,50,38,j===14?"09":"q"+j);
    }
    button(72,858,190,"Câu trước",number===14?"q13":"09",white,ink,"arrow-left");
    button(409,858,207,"Đánh dấu","flag",white,ink,"flag");
    button(761,858,212,"Câu sau",number===14?"q15":number===13?"09":"submit",blue,white,"arrow-right");
    return;
   }
   mid(100,237,host?(reveal?"12 / 16 trả lời đúng":"16 học viên đã tham gia"):reveal?k==="wait"?"Đã gửi câu trả lời":k==="retry"?"Hãy thử lại":"Chính xác!":"Chọn một đáp án",1240,19,sub);
   mid(92,302,q,1256,54,white,800);
   const colors=["#235BC5","#A52868","#007568","#974616"];
   answers.forEach((label,i)=>{
     const x=76+i%2*655,y=451+Math.floor(i/2)*155;
     box(x,y,630,135,reveal&&i!==0?"#49366B":colors[i],20);
     box(x+23,y+39,57,57,white,16);
     mid(x+23,y+51,"ABCD"[i],57,22,colors[i]);
     text(x+109,y+47,label,370,27,white,750);
     if(host&&reveal)text(x+494,y+49,[12,3,1,0][i]+" lượt",110,20,white,700,"right");
     if(!host&&!reveal)hit(x,y,630,135,p===2?i?"retry":"result":"wait");
   });
   if(host){
     button(76,805,320,reveal?"Câu tiếp theo":"Khóa và hiện kết quả",reveal?"4/round":p===5?"score":"locked",white,purple,"chart-column");
     button(1092,805,244,"Xem báo cáo","4/report","#543584",white,"chart-column");
   }else if(reveal)button(584,805,272,p===2?"Làm lại":"Trở về lớp",p===2?"quiz":"5/11",white,purple);
   else mid(120,830,"Chọn ô màu tương ứng với câu trả lời của bạn",1200,17,sub,500);
 });
}
for(const k of ["11","12","teacher","student","progress","members","work","video","assignWork","host","lobby"]){
 const teaching=["teacher","progress","assignWork","host","lobby"].includes(k);
 screen(5,k,({b,box,text,mid,icon,hit,button,header,bar})=>{
   header(3);
   const x=86;
   const title=k==="11"?"Lớp học của tôi":"JLPT N3 · Sáng T3/T5";
   text(x,128,teaching?"GIÁO VIÊN     /     N3":"HỌC SINH     /     NHẬT NGỮ",590,14,muted,750);
   text(x,166,title,780,36,ink,800);
   button(920,150,188,teaching?"Lớp đang học":"Lớp tôi dạy",teaching?"11":"teacher",white,ink,"school");
   button(1128,150,226,teaching?"Giao bài":"Tham gia lớp",teaching?"assignWork":"join",blue,white,"plus");
   if(k==="11"){
     [["JLPT N3 · Sáng T3/T5","Phạm Thanh Hương",.74,blue,"book-open"],["Kaiwa cuối tuần","Sato Kenji",.60,mint,"headphones"],["Luyện đề cấp tốc","Nguyễn Đức Anh",.82,purple,"notebook-pen"]].forEach(([s,t,n,c,ic],i)=>{
       const X=x+430*i;
       box(X,262,408,282,white,22,line);
       box(X+15,277,378,100,c,15);
       icon(ic,X+38,306,42,white);
       text(X+103,312,["N3    /    01","KAIWA    /    02","JLPT    /    03"][i],220,18,white,800);
       text(X+22,402,s,370,21,ink,750);
       text(X+22,445,t,272,15,muted);
       text(X+306,445,Math.round(n*100)+"%",74,16,c,750,"right");
       bar(X+22,499,364,n,c);hit(X,262,408,282,["12","video","4/09"][i]);
     });
   }else{
    const tabs=teaching?[["Tổng quan","teacher"],["Giao bài","assignWork"],["Tiến độ","progress"],["Live Quiz","host"],["Mã mời","invite"]]:[["Học liệu","12"],["Bài tập","work"],["Video","video"],["Thành viên","members"]];
    box(x,248,1268,67,white,14,line);
    tabs.forEach(([s,t],i)=>{
      const X=x+10+i*185,on=k===t||k==="student"&&i===0||k==="lobby"&&i===3;
      if(on)box(X,257,175,48,"#E9EEFF",10);
      mid(X,271,s,175,15,on?blue:muted);hit(X,257,175,48,t);
    });
   }
   const top=k==="11"?582:355;
   const roster=["progress","members","lobby"].includes(k);
   const rows=roster?[["Thanh Hà","18 / 24 thẻ","Đã nộp"],["Minh An","Chưa bắt đầu","Chưa nộp"],["Khánh Vy","24 / 24 thẻ","Đã nộp"],["Đức Anh","12 / 24 thẻ","Đang học"]]:
    k==="video"?[["Hội thoại tại nhà ga","08:12","Phát","13"],["Ngữ pháp chuyển tiếp","32:00","Phát","13"]]:
    k==="host"?[["Kanji N3","10 câu","Chọn","lobby"],["Đọc hiểu bài 12","12 câu","Chọn","lobby"]]:
    k==="assignWork"?[["Học phần","Kanji N3","24 thẻ"],["Lớp nhận","N3 sáng","18 học viên"],["Hạn nộp","Hôm nay","20:00"]]:
    [["Đọc hiểu bài 12","Hôm nay · 20:00",teaching?"12 / 18":"Cần nộp",teaching?"progress":"4/09"],["Kanji N3 · 24 thẻ","Ngày mai · 09:00",teaching?"15 / 18":"Ôn tập",teaching?"progress":"4/08"],["Hội thoại tại nhà ga","Video · 08:12",teaching?"9 / 18":"Xem bài",teaching?"progress":"video"],["Luyện thi JLPT N3","Thứ sáu · 14:00",teaching?"4 / 18":"Làm bài",teaching?"progress":"4/09"]];
   box(x,top,838,915-top,white,21,line);
   text(x+32,top+28,({progress:"Tiến độ từng học viên",members:"Thành viên lớp",video:"Video bài giảng",host:"Chọn bộ câu hỏi",lobby:"Phòng chờ   /   842 910",teacher:"Bài đã giao",assignWork:"Kiểm tra trước khi giao",work:"Bài tập của lớp","12":"Học liệu tuần này"})[k]||"Sắp đến hạn",710,23,ink,750);
   rows.slice(0,k==="11"?3:4).forEach(([a,d,s,t],i)=>{
    const Y=top+88+i*(k==="11"?77:96);
    box(x+32,Y,48,48,"#EDF1FF",13);icon(roster?"user":["notebook-pen","layers","video","book-open"][i],x+44,Y+12,24);
    text(x+98,Y+11,a,323,17,ink,700);
    text(x+413,Y+13,k==="lobby"?"Đã vào phòng":k==="members"?"Học viên":d,188,15,muted);
    const warn=s==="Cần nộp"||s==="Chưa nộp";
    if(!["members","lobby"].includes(k)){
      box(x+628,Y+3,145,40,warn?"#FFF0DB":"#E7F6F2",12);
      mid(x+628,Y+13,s,145,14,warn?"#94420D":mint);
    }
    if(t)hit(x+24,Y-4,784,57,t);
   });
   const y=top,c=teaching?purple:blue;
   box(950,y,404,915-y,white,21,line);
   icon(teaching?"chart-column":"book-open",982,y+32,28,c);
   text(1026,y+33,teaching?"Điều hành lớp":"Mục tiêu tuần",280,19,ink,750);
   text(982,y+96,teaching?k==="lobby"?"16 / 18":"12 / 18":"18 / 24",335,39,c,800);
   text(982,y+155,teaching?k==="lobby"?"Học viên đã vào phòng":"Học viên đã nộp bài":"Thẻ đã ôn trong tuần",327,16,muted);
   bar(982,y+202,336,teaching?k==="lobby"?16/18:12/18:.75,c);
   const [l,t]=({assignWork:["Xác nhận giao","progress"],host:["Mở phòng chờ","lobby"],lobby:["Bắt đầu Live Quiz","live"],teacher:["Tạo Live Quiz","host"],progress:["Về tổng quan","teacher"]})[k]||["Ôn tiếp 6 thẻ","4/08"];
   button(982,y+247,338,l,t,c,white,"arrow-right");
   if(k!=="11")button(982,y+320,338,teaching?"Tạo lớp mới":"Danh sách lớp",teaching?"create":"11",white,ink,"school");
 });
}
screen(4,"join",({b,box,mid,icon,button,hit})=>{
 b.rect(0,0,1440,960,{gradient:linGrad("#201549","#382065",0,0,1,1),r:0});
 mid(0,83,"HQuizlet   /   Live Quiz",1440,24,white);
 box(366,179,708,590,white,32);
 icon("radio",696,226,48,purple);
 mid(386,298,"Tham gia phòng",668,36,ink,800);
 mid(386,365,"Nhập mã 6 số do giáo viên cung cấp",668,18,muted,500);
 [..."842910"].forEach((n,i)=>{
   const x=464+i*88;
   box(x,445,72,85,bg,15,line);mid(x,464,n,72,34,ink);
 });
 mid(386,566,"Minh An    /    JLPT N3 · Sáng T3/T5",668,17,muted);
 button(464,640,512,"Vào phòng","play",purple,white,"arrow-right");
 mid(430,823,"Trở về trang chủ",580,17,white);
 hit(510,809,420,52,"2/02");
});
console.log(changes.length,"changes",checks.length,"active routes");
if(process.argv.includes("--apply")&&changes.length){
 assert.equal((await current()).revn,before.revn);
 await updateFile(cookie,file,before.revn,before.vern??0,changes);
 const saved=await current();
 for(const [p,id,target] of checks){
  const link=saved.data.pagesIndex[p].objects[id].interactions[0];
  assert.equal(link.destination||link.url,target);
 }
 console.log("Verified",saved.revn);
}
}
