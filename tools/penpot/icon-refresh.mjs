// npm ci --prefix tools/penpot/.icon-tools
import {before,current,file,cookie,updateFile} from "./desktop-journeys.mjs";
import {PageBuilder,FrameCtx,tmap,tk,tu,sh,mat,selrect,pts} from "./neu-builder.mjs";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
const local=createRequire(new URL("./.icon-tools/package.json",import.meta.url));
const svgpath=local("svgpath"),icons=local("./node_modules/lucide-static/icon-nodes.json");
const map=Object.fromEntries("✉️:mail 🎓:graduation-cap 🔒:lock 👩‍🏫:presentation 👤:user 🧠:brain 🎬:clapperboard 🔍:search 🛡️:shield-check 🔔:bell 🔥:flame ⚡:zap 🏫:school ✨:sparkles 📚:library 🏠:house 💳:wallet ⏰:alarm-clock 🎧:headphones 🔊:volume-2 📝:notebook-pen 📁:folder 🔎:search 📘:book 🃏:layers 📊:chart-column 📥:inbox ⭐:star ▶:play ⏱:timer 👥:users 🏆:trophy 🧩:puzzle 💡:lightbulb 🚩:flag ✍️:pen-line 📦:package 🔑:key 🎥:video 📌:pin 📖:book-open".split(" ").map(s=>s.split(":")));
function path([tag,a]){
 if(tag==="path")return a.d;
 if(tag==="circle")return `M${a.cx-a.r} ${a.cy}a${a.r} ${a.r} 0 1 0 ${2*a.r} 0a${a.r} ${a.r} 0 1 0 ${-2*a.r} 0Z`;
 if(tag==="line")return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
 if(tag==="polyline"||tag==="polygon")return "M"+a.points+(tag==="polygon"?"Z":"");
 if(tag==="rect"){
   const r=Number(a.rx||0),w=a.width-2*r,h=a.height-2*r;
   const corner=(x,y)=>r?`a${r} ${r} 0 0 1 ${x} ${y}`:"";
   return `M${Number(a.x)+r} ${a.y}h${w}${corner(r,r)}v${h}${corner(-r,r)}h${-w}${corner(-r,-r)}v${-h}${corner(r,-r)}Z`;
 }
 throw Error(tag);
}
export function content(name,x,y,size){
 assert(icons[name],name);
 return icons[name].flatMap(node=>{
   const d=svgpath(path(node)).abs().unshort().unarc().scale(size/24).translate(x,y).round(3);
   assert(!d.err,d.err);
   const result=[];
   d.iterate(([cmd,...v],i,px,py)=>{
     if(cmd==="H"){cmd="L";v.push(py)}
     if(cmd==="V"){cmd="L";v.unshift(px)}
     if(cmd==="Q"){
       const [cx,cy,x,y]=v;
       cmd="C";
       v=[(px+2*cx)/3,(py+2*cy)/3,(x+2*cx)/3,(y+2*cy)/3,x,y];
     }
     const type={M:"move-to",L:"line-to",C:"curve-to",Z:"close-path"}[cmd];
     assert(type,cmd);
     const [x,y]=v.slice(-2);
     assert(v.every(Number.isFinite));
     result.push(tmap({command:tk(type),params:tmap(cmd==="Z"?{}:cmd==="C"?{c1x:v[0],c1y:v[1],c2x:v[2],c2y:v[3],x,y}:{x,y})}));
   });
   return result;
 });
}
const changes=[],check=[],buttons=[];
function mod(page,o,obj){
 changes.push(tmap({type:tk("mod-obj"),"page-id":tu(page),id:tu(o.id),operations:Object.entries(obj).map(([attr,val])=>tmap({type:tk("set"),attr:tk(attr),val}))}));
}
for(const page of process.argv[1].endsWith("icon-refresh.mjs")?before.data.pages:[]){
 const objects=before.data.pagesIndex[page].objects,all=Object.values(objects);
 const taps=new Set(all.filter(o=>o.interactions?.length).map(o=>[o.x,o.y,o.width,o.height].join()));
 for(const o of all){
   if(o.hidden)continue;
   if(o.type==="rect"&&(o.name.startsWith("Btn")||o.name==="Box"&&o.width>=200&&[54,60].includes(o.height)&&taps.has([o.x,o.y,o.width,o.height].join())&&o.y-objects[o.frameId].y>=650)){
     const primary=o.name.startsWith("BtnPrimary"),soft=/^Btn(Soft|Google)/.test(o.name);
     const color=primary?"#2655D7":soft?"#FFFFFF":o.fills?.[0]?.fillColor;
     if(!color||o.r1===12&&(o.shadow?.length??0)<=1)continue;
     const shadow=primary?[sh("drop-shadow","#173D96",0,3,7,0,.18)]:[];
     mod(page,o,{r1:12,r2:12,r3:12,r4:12,shadow,fills:[tmap({"fill-color":color,"fill-opacity":1})],strokes:soft?[tmap({"stroke-color":"#C6D1E3","stroke-width":1,"stroke-style":tk("solid"),"stroke-alignment":tk("inner"),"stroke-opacity":1})]:[]});
     buttons.push([page,o.id]);
   }
   if(o.type!=="text")continue;
   const para=o.content?.children?.[0]?.children?.[0],leaf=para?.children?.[0];
   if(!leaf?.text||para.children.length!==1)continue;
   const token=leaf.text.split(" ")[0],name=map[token];
   if(!name)continue;
   const rest=leaf.text.slice(token.length).trim();
   const size=Math.min(32,Math.max(16,Math.round(parseFloat(leaf.fontSize)*1.2)));
   const centered=para.textAlign==="center";
   const offset=rest?(centered?Math.max(0,(o.width-rest.length*parseFloat(leaf.fontSize)*.61-size-6)/2):0):(o.width-size)/2;
   const x=o.x+offset,y=o.y+(o.height-size)/2;
   const id=randomUUID(),parent=tu(o.parentId),frame=tu(o.frameId);
   const color=leaf.fills?.[0]?.fillColor?.toLowerCase()==="#ffffff"?"#FFFFFF":token==="🔥"?"#BA5214":token==="⭐"?"#AE6800":o.x-objects[o.frameId].x<60?"#324D80":"#2856C7";
   const obj=tmap({id:tu(id),type:tk("path"),name:"Lucide / "+name,x,y,width:size,height:size,rotation:0,selrect:selrect(x,y,size,size),points:pts(x,y,size,size),transform:mat(),"transform-inverse":mat(),"frame-id":frame,"parent-id":parent,content:content(name,x,y,size),fills:[],strokes:[tmap({"stroke-color":color,"stroke-width":size*.081,"stroke-opacity":1,"stroke-style":tk("solid"),"stroke-alignment":tk("center"),"stroke-cap-start":tk("round"),"stroke-cap-end":tk("round")})]});
   changes.push(tmap({type:tk("add-obj"),"page-id":tu(page),id:tu(id),"parent-id":parent,"frame-id":frame,obj}));
   if(rest){
     const pb=new PageBuilder(page);
     const dx=offset+size+6;
     new FrameCtx(pb,o.frameId,0,0,0,0).text(o.x+dx,o.y,rest,{w:Math.max(40,o.width-dx),h:o.height,font:leaf.fontFamily,size:Number(leaf.fontSize),weight:Number(leaf.fontWeight),color:leaf.fills[0].fillColor});
     changes.push(...pb.changes);
   }
   mod(page,o,{hidden:true});
   check.push([page,id,o.id]);
 }
}
console.log(check.length,"icons",buttons.length,"buttons");
if(changes.length&&process.argv.includes("--apply")){
 assert.equal((await current()).revn,before.revn);
 await updateFile(cookie,file,before.revn,before.vern??0,changes);
 const after=await current();
 for(const [p,id,old] of check){
   const a=after.data.pagesIndex[p].objects;
   assert(a[old].hidden&&a[id].type==="path"&&a[id].content);
 }
 for(const [p,id] of buttons)assert.equal(after.data.pagesIndex[p].objects[id].r1,12);
 console.log("Verified",after.revn);
}
