// Run after desktop-journeys.mjs. Only --apply writes to the current Penpot file.
import {ids,before,current,BASE,file,cookie,updateFile} from "./desktop-journeys.mjs";
import {PageBuilder,FrameCtx,tmap,tu,tk,N} from "./neu-builder.mjs";
import assert from "node:assert/strict";
const changes=[],checks=[];
const root="00000000-0000-0000-0000-000000000000";
const pages=ids.map(id=>before.data.pagesIndex[id].objects);
const boards=pages.map(a=>a[root].shapes.map(k=>a[k]).filter(o=>o.type==="frame"));
const original=boards.map(list=>list.filter(o=>/^\d\d/.test(o.name)).sort((a,b)=>a.x-b.x));
const home=original[2][0];
assert(home.name.startsWith("02 · Trang chủ"));
const hidden=boards[1].filter(b=>/^UX · (role|student|teacher) ·/.test(b.name));
assert.equal(hidden.length,3);
function set(p,o,attr,val){
 changes.push(tmap({type:tk("mod-obj"),"page-id":tu(ids[p]),id:tu(o.id),operations:[tmap({type:tk("set"),attr:tk(attr),val})]}));
}
for(const b of hidden)if(!b.hideInViewer)set(1,b,"hide-in-viewer",true);
function connect(p,b,x,y,w,h,q,j,existing){
 const target=j==="join"?boards[q].find(f=>f.name.startsWith("UX · join ·")):original[q][j];
 assert(target&&!target.hideInViewer);
 const index=boards[q].filter(f=>!f.hideInViewer&&!hidden.includes(f)).indexOf(target);
 assert(index>=0&&(index===j||j==="join"));
 const url=p===q?null:BASE+"/#/view?file-id="+file+"&page-id="+ids[q]+"&index="+index+"&section=interactions&zoom=fit";
 const link=tmap({"event-type":tk("click"),...(url?{"action-type":tk("open-url"),url}:{"action-type":tk("navigate"),destination:tu(target.id),"preserve-scroll":false})});
 const name="Web nav "+x+","+y;
 const old=existing||Object.values(pages[p]).find(o=>o.frameId===b.id&&o.name===name);
 let id=old?.id;
 if(old){
   const prev=old.interactions?.[0];
   if(url?prev?.url!==url:prev?.destination!==target.id)set(p,old,"interactions",[link]);
 }else{
   const pb=new PageBuilder(ids[p]);
   const ctx=new FrameCtx(pb,b.id,b.x,b.y,b.width,b.height);
   id=ctx.rect(x,y,w,h,{name,fill:N.white,opacity:.001,r:4});
   const c=pb.changes[0];
   c[c.indexOf("~:obj")+1].push("~:interactions",[link]);
   changes.push(c);
 }
 checks.push({p,id,url,target});
}
let successes=0;
for(let p=1;p<=5;p++){
 for(const b of boards[p]){
  const i=original[p].indexOf(b);
  const children=Object.values(pages[p]).filter(o=>o.frameId===b.id);
  if(children.some(o=>o.name.startsWith("Studio 2 / ")||o.name.startsWith("Workspace 3 / ")))continue;
  const area=(x,y,w,h,q,j)=>connect(p,b,x,y,w,h,q,j);
  const redirect=(o,q,j)=>connect(p,b,0,0,0,0,q,j,o);
  if(children.some(o=>o.name==="SoftSidebar")){
   for(const [y,q,j] of [[110,2,0],[160,3,0],[210,2,1],[260,5,0],[310,4,2],[414,5,2],[822,5,3],[872,5,4]]){
     if(p!==q||i!==j)area(16,y,212,42,q,y===310?"join":j);
   }
   area(16,14,210,55,2,0);
   area(1366,18,44,44,5,3);
  }
  if(i<0&&p>=2)area(60,12,200,64,2,0);
  if(p===1&&!hidden.includes(b)){
    for(const o of children.filter(o=>o.name==="UX tap role"||o.name==="UX tap teacher")){
      redirect(o,2,0);successes++;
    }
  }
  if(p===2&&i===0){
    for(const o of children.filter(o=>o.name.startsWith("UX tap "))){
      if(o.name==="UX tap learn")redirect(o,4,o.y-b.y===562&&o.x-b.x===664?1:0);
      if(o.name==="UX tap quiz")redirect(o,4,1);
    }
  }
  if(p===3&&(i===0||i===2)){
    const types=i===0?[0,1,1,0,0,1]:[0,0,1,1,1,1];
    types.forEach((j,k)=>area(280+k%3*384,(i===0?258:336)+Math.floor(k/3)*230,362,206,4,j));
  }
  if(p===3&&i===1)for(let k=1;k<4;k++)area(280+k%2*578,238+Math.floor(k/2)*238,552,212,3,2);
  if(p===4&&i===0)for(const o of children.filter(o=>o.name==="UX tap folder"))redirect(o,3,2);
  if(p===4&&i===2){
    const ctx=new PageBuilder(ids[p]);
    if(!children.some(o=>o.name==="Web home label")){
      new FrameCtx(ctx,b.id,b.x,b.y,b.width,b.height).text(1000,28,"‹  Trang chủ",{name:"Web home label",w:160,color:N.white,size:15,weight:700});
      changes.push(...ctx.changes);
    }
    area(990,15,160,44,2,0);
  }
  if(p===5&&i===0)for(let k=0;k<3;k++)area(280+k*384,272,362,312,5,1);
  if(p===5&&i===3){
   if(!children.some(o=>o.name==="Web logout label")){
    const ctx=new PageBuilder(ids[p]);
    new FrameCtx(ctx,b.id,b.x,b.y,b.width,b.height).text(40,742,"Đăng xuất",{name:"Web logout label",w:156,color:N.primaryDeep,size:14,weight:700});
    changes.push(...ctx.changes);
   }
   area(20,728,202,48,1,0);
  }
 }
}
assert.equal(successes,boards[1].some(f=>f.shapes.some(id=>pages[1][id].name.startsWith("Workspace 3 / ")))?2:5);
console.log(checks.length,"routes",changes.length,"changes",successes,"auth links");
if(changes.length&&process.argv.includes("--apply")){
 assert.equal((await current()).revn,before.revn);
 await updateFile(cookie,file,before.revn,before.vern??0,changes);
}
if(!changes.length||process.argv.includes("--apply")){
 const after=await current();
 for(const {p,id,url,target} of checks){
   const link=after.data.pagesIndex[ids[p]].objects[id].interactions[0];
   assert.equal(link.eventType,"click");
   assert.equal(link.actionType,url?"open-url":"navigate");
   assert.equal(url?link.url:link.destination,url||target.id);
 }
 for(const b of hidden)assert(after.data.pagesIndex[ids[1]].objects[b.id].hideInViewer);
 console.log("Verified",after.revn,home.name);
}
