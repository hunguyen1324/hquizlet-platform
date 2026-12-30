import { writeFileSync } from "node:fs";
export function preview(pages, render) {
  const screens = [];
  for (const [p, [group, titles]] of pages.entries()) {
    titles.forEach((title, i) => {
      const shapes = [];
      const board = () => ({
        rect(x, y, w, h, { fill, r, stroke }) {
          shapes.push([x, y, w, h, fill, r, stroke]);
        },
        text(x, y, s, { size, color, weight, w, align }) {
          shapes.push([x, y, w, s, size, color, weight, align]);
        },
      });
      render({ board }, p, i);
      screens.push([group, title, shapes]);
    });
  }
  writeFileSync(
    "docs/design/penpot/studio.html",
    `<!doctype html>
<html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HQuizlet · 71 màn hình</title>
<style>
body{margin:0;background:#dfe7e3;font:16px Arial;color:#112f32}header{background:#112f32;color:white;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 3%}button,select{font:inherit;padding:10px;border-radius:10px;border:0;cursor:pointer}button{background:#d6f590}button:disabled{opacity:.45}main{width:min(96%,1440px,calc((100vh - 92px)*1.5));margin:12px auto}svg{display:block;width:100%;font-family:Inter,Arial,sans-serif}b{margin-right:auto}
</style>
<header><b>HQuizlet</b><select aria-label="Màn hình"></select><button aria-label="Trước">←</button><span></span><button aria-label="Tiếp">→</button></header><main></main>
<script>
const data=${JSON.stringify(screens).replaceAll("<", "\\u003c")};
const sel=document.querySelector('select'),[prev,next]=document.querySelectorAll('button');
let group;
data.forEach(([g,t],i)=>{if(group?.label!==g){group=document.createElement('optgroup');group.label=g;sel.append(group)}group.append(new Option((i+1)+' · '+t,i))});
function show(i){
 i=Math.max(0,Math.min(data.length-1,i));sel.selectedIndex=i;prev.disabled=i===0;next.disabled=i===data.length-1;
 document.querySelector('span').textContent=(i+1)+' / '+data.length;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 1440 960');svg.style.background='#f5f7f4';
 for(const a of data[i][2]){
 const [x,y,w,d,e,f,g,h]=a;
 const el=document.createElementNS(svg.namespaceURI,h?'text':'rect');
 const attrs=h?{x:h==='center'?x+w/2:x,y:y+e,'font-size':e,'font-weight':g,fill:f,'text-anchor':h==='center'?'middle':'start'}:{x,y,width:w,height:d,fill:e,rx:f,stroke:g||'none'};
 for(const [key,val] of Object.entries(attrs))el.setAttribute(key,val);
 svg.append(el);
 if(h){let line='';const canvas=document.createElement('canvas').getContext('2d');canvas.font=g+' '+e+'px Inter, Arial';
 const add=()=>{const t=document.createElementNS(svg.namespaceURI,'tspan');t.setAttribute('x',attrs.x);t.setAttribute('dy',el.children.length?e*1.35:0);t.textContent=line;el.append(t)};
 for(const word of d.split(' ')){if(line&&canvas.measureText(line+' '+word).width>w){add();line=''}line+=(line?' ':'')+word}add()}
 }
 document.querySelector('main').replaceChildren(svg);location.hash=i+1;
}
sel.onchange=()=>show(sel.selectedIndex);prev.onclick=()=>show(sel.selectedIndex-1);next.onclick=()=>show(sel.selectedIndex+1);
onkeydown=e=>{if(e.target===sel)return;if(e.key==='ArrowRight')next.click();if(e.key==='ArrowLeft')prev.click()};
onhashchange=()=>{const i=Number(location.hash.slice(1))-1;if(i!==sel.selectedIndex)show(i||0)};
show(Number(location.hash.slice(1)||5)-1);
</script></html>`,
  );
}
