/* Reads a weekly plan PDF made in the school's template back into days and fields, to start a new plan from it.
   The table lines are found in the drawn page, so each cell keeps its own text. */
{
const HEADS=[[/^APLICA[ÇC][ÃA]O/i,'apl'],[/^COMO AVALIAR/i,'aval'],[/^(ATIVIDADES? DE CASA|HOMEWORK$)/i,'casa'],[/^OBSERVA[ÇC][ÕO]ES\s*:?/i,'aviso'],[/^INSPIRE-SE\W*$/i,'aviso'],[/^(DATAS? IMPORTANTES?|LEMBRETES?|ROTINA)/i,'aviso',1]];
function grid(cv,S){const x=cv.getContext('2d',{willReadFrequently:true}),w=cv.width,h=cv.height,d=x.getImageData(0,0,w,h).data;
  /* the template's thin blue-violet lines */
  const blue=(i,j)=>{const k=(j*w+i)*4,r=d[k],g=d[k+1],b=d[k+2];return b>r+25&&b>g+20&&b>90&&!(r<40&&g<60&&b<115)};
  const near=(a,t)=>{const o=[];for(const v of a)if(!o.length||v-o[o.length-1]>t)o.push(v);return o};
  let lx=-1,best=0;for(let i=3*S;i<40*S;i++){let n=0;for(let j=100*S;j<570*S;j+=2)if(blue(i,j))n++;if(n>best){best=n;lx=i}}if(best<60*S)return null;
  const ys=[];for(let j=88*S;j<h-2;j++){let n=0;for(let i=lx+3*S;i<lx+60*S;i+=2)if(blue(i,j))n++;if(n>57*S/2*.7)ys.push(j)}const Y=near(ys,4*S);if(Y.length<3)return null;
  const xs=[],y0=Y[1]+2,y1=Y[Y.length-1]-2;for(let i=lx;i<w*.86;i++){let n=0,t=0;for(let j=y0;j<y1;j+=2){t++;if(blue(i,j))n++}if(n>t*.6)xs.push(i)}const X=near(xs,8*S);
  return X.length>=5?{X:X.map(v=>v/S),Y:Y.map(v=>v/S)}:null}
const join=(ls,para)=>{let s='',p=null;for(const l of ls){s+=(p?(para&&l.y-p.y>p.h*1.9?'\n':' '):'')+l.s;p=l}return s.replace(/ {2,}/g,' ').trim()};
/* what is in one day's column of the "Referências" page, as a picture; empty columns give nothing */
const INKED=(d,k)=>d[k]<235||d[k+1]<235||d[k+2]<235,ONGREY=(d,k)=>Math.abs(d[k]-217)+Math.abs(d[k+1]-217)+Math.abs(d[k+2]-217)>40;
function crop(cv,S,x0,x1,y0,y1,ink=INKED){const X=Math.round(x0*S),Y=Math.round(y0*S),w=Math.round((x1-x0)*S),h=Math.round((y1-y0)*S);if(w<20||h<20)return'';const d=cv.getContext('2d').getImageData(X,Y,w,h).data;let a=w,b=-1,c=h,e=-1;for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(ink(d,(j*w+i)*4)){if(i<a)a=i;if(i>b)b=i;if(j<c)c=j;if(j>e)e=j}
  if(b-a<12*S||e-c<6*S)return'';const m=2*S;a=Math.max(0,a-m);c=Math.max(0,c-m);b=Math.min(w,b+m);e=Math.min(h,e+m);const o=document.createElement('canvas');o.width=b-a;o.height=e-c;o.getContext('2d').drawImage(cv,X+a,Y+c,b-a,e-c,0,0,b-a,e-c);return o.toDataURL('image/jpeg',.8)}
/* a wide row becomes its pictures, one by one, each with the words that stood beside it */
function pieces(cv,S,x0,x1,y0,y1,its){const X=Math.round(x0*S),Y=Math.round(y0*S),w=Math.round((x1-x0)*S),h=Math.round((y1-y0)*S),d=cv.getContext('2d').getImageData(X,Y,w,h).data,seg=[];let a=-1,z=0;for(let i=0;i<w;i++){let n=0;for(let j=0;j<h;j++)if(INKED(d,(j*w+i)*4)){n=1;break}if(n){if(a<0)a=i;z=i}else if(a>=0&&i-z>7*S){seg.push([a,z]);a=-1}}if(a>=0)seg.push([a,z]);
  const out=[];let cap='';for(const[p,q]of seg){const l=x0+p/S,r=x0+q/S;if(r-l<5)continue;const t=its.filter(t=>t.y>y0&&t.y<y1&&t.x+t.w/2>l-1&&t.x+t.w/2<r+1).sort((m,n)=>Math.abs(m.y-n.y)<3?m.x-n.x:m.y-n.y),tx=t.map(k=>k.s.trim()).join(' ');const right=t.length?Math.max(...t.map(k=>k.x+k.w)):0;
      if(t.length&&right>r-6){cap=(cap+' '+tx).trim();continue}const src=crop(cv,S,Math.max(l-1,right+1),r+1,y0,y1);if(src){out.push({k:'img',src,cap:(cap+' '+tx).trim()});cap=''}}
  if(cap){const u=out[out.length-1];u?u.cap=(u.cap+' '+cap).trim():out.push({k:'img',src:crop(cv,S,x0,x1,y0,y1),cap:''})}return out.filter(r=>r.src)}
/* the references come in columns (one day each) or, in July, in rows */
const DM=/^\s*(\d{1,2})\s*\/+\s*(\d{1,2})\s*$/;
async function refsOf(pg,v,its,week){const S=3.2,ds=its.filter(t=>DM.test(t.s)).map(t=>({x:t.x,c:t.x+t.w/2,y:t.y,m:t.s.match(DM)})),cols=ds.filter(q=>q.y<150),rows=ds.filter(q=>q.y>=150&&q.x<140).sort((a,b)=>a.y-b.y);if(!ds.length)return;
  const vp=pg.getViewport({scale:S}),cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;const x=cv.getContext('2d',{willReadFrequently:true});await pg.render({canvasContext:x,viewport:vp}).promise;
  const px=(a,b)=>x.getImageData(Math.round(a*S),Math.round(b*S),1,1).data,line=p=>p[2]>p[0]+25&&p[2]>90,add=(q,l)=>{const day=week.days.find(d=>d.day===+q.m[1]&&d.month===+q.m[2]);if(day)day.refs=[...(day.refs||[]),...l.filter(r=>r.src)]};
  if(cols.length)for(const q of cols){/* the grey heading ends where the white column starts */let y=q.y+4;for(;y<190;y+=.5){const p=px(q.c-60,y);if(p[0]>245&&p[1]>245&&p[2]>245)break}let e=588;while(e>y+20&&!line(px(q.c-45,e))&&!line(px(q.c+45,e)))e-=.25;if(e<=y+20)e=578;add(q,[{k:'img',src:crop(cv,S,q.c-69,q.c+69,y+2,e-1.5),cap:''}])}
  else{let bx=100;while(bx<220&&!line(px(bx,rows[0].y+12)))bx+=.25;for(const q of rows){let a=q.y,b=q.y;while(a>95&&!line(px(20,a)))a-=.25;while(b<582&&!line(px(20,b)))b+=.25;add(q,pieces(cv,S,bx+2,822,a+1.5,b-1.5,its))}}
  cv.width=0}
/* passages the planner set in bold, to keep them bold in the new page */
function bolds(pg,its,seen){const isB=f=>{if(!(f in seen)){let n='';try{n=pg.commonObjs.get(f)?.name||''}catch(e){}seen[f]=/bold|black|heavy/i.test(n)}return seen[f]};const out=[];let cur='',y=null;for(const t of [...its].sort((a,b)=>Math.abs(a.y-b.y)<3?a.x-b.x:a.y-b.y)){if(isB(t.f)){cur+=(cur&&!/\s$/.test(cur)&&(t.y-y>3||t.gap)?' ':'')+t.s;y=t.y}else if(/\S/.test(t.s)){if(cur)out.push(cur);cur=''}}if(cur)out.push(cur);return out.map(x=>x.replace(/\s+/g,' ').trim()).filter(x=>x.length>2)}
async function read(data,{pdfjs,lines,refs}){const doc=await pdfjs.getDocument({data}).promise,out={weeks:[],grade:'',bim:0,pages:doc.numPages},seen={};
  for(let n=1;n<=Math.min(doc.numPages,40);n++){const pg=await doc.getPage(n),v=pg.getViewport({scale:1}),tc=await pg.getTextContent();
    const its=tc.items.filter(t=>t.str&&t.str.trim()).map(t=>{const[x,y]=v.convertToViewportPoint(t.transform[4],t.transform[5]);return{x,y,w:t.width,h:t.height||8,s:t.str,f:t.fontName}});
    if(!its.some(t=>/^Sequ[êe]ncia/i.test(t.s.trim()))){const w=out.weeks[out.weeks.length-1],txt=its.map(t=>t.s.trim()).join(' ');if(!w||/FEEDBACK/.test(txt))continue;const inf=w.days.some(d=>d.area)&&/ANOS/i.test(out.grade);
      if(inf&&its.some(t=>DM.test(t.s))){if(refs)await refsOf(pg,v,its,w)}else if(!inf&&txt.length>60){/* a page of notes the editor has no fields for goes along as it is */w.after.push(n);if(its.some(t=>DM.test(t.s)))w.dated=true}continue}
    const S=2,vp=pg.getViewport({scale:S}),cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;await pg.render({canvasContext:cv.getContext('2d',{willReadFrequently:true}),viewport:vp}).promise;const g=grid(cv,S);cv.width=0;if(!g)continue;let insp='';{const t=refs&&its.find(t=>/^Inspire/i.test(t.s.trim())&&t.x>600);if(t){const q=pg.getViewport({scale:3.2}),c=document.createElement('canvas');c.width=q.width;c.height=q.height;await pg.render({canvasContext:c.getContext('2d',{willReadFrequently:true}),viewport:q}).promise;insp=crop(c,3.2,t.x>690?t.x-30:676,836,t.y+5,592,ONGREY);c.width=0}}
    const[X,Y]=[g.X,g.Y],days=[];for(let r=0;r+1<Y.length;r++){const cell=c=>lines(its.filter(t=>t.y>Y[r]&&t.y<=Y[r+1]+1&&t.x+t.w/2>X[c]&&t.x+t.w/2<X[c+1]));const a=cell(0),m=a.map(l=>l.s).join(' ').replace(/(\d)\s+(?=\d?\/)/,'$1').match(/(\d{1,2})\s*\/+\s*(\d{1,2})/);if(!m)continue;
      const area=join(a).replace(/(\d)\s+(?=\d?\/)/,'$1').replace(/\d{1,2}\s*\/+\s*\d{1,2}/,'').replace(/^[\s.;-]+|[\s.;]+$/g,''),con=join(cell(1)),obj=join(cell(2)),seq=join(cell(3),true),off=/^\W*(feriado|recesso|carnaval|emenda)\W*$/i.exec(seq||con);
      days.push({day:+m[1],month:+m[2],area,con:off?'':con,obj:off?'':obj,seq:off?'':seq,off:!!off,why:off?(seq||con):'',bold:off?[]:bolds(pg,its.filter(t=>t.y>Y[r]&&t.y<=Y[r+1]+1&&t.x+t.w/2>X[3]&&t.x+t.w/2<X[4]),seen)})}
    const side={apl:'',aval:'',casa:'',aviso:''};let k='';const sl=lines(its.filter(t=>t.x>X[4]+2)),acc={};for(const l of sl){const t=HEADS.find(([re])=>re.test(l.s));if(t){k=t[1];const r=t[2]?l.s:k==='aviso'?l.s.replace(t[0],'').trim():'';if(r)(acc[k]=acc[k]||[]).push({...l,s:r});continue}if(/APRENDIZAGEM$/.test(l.s)&&l.s===l.s.toUpperCase())continue;const b=l.s.match(/(\d)\s*[º°]\s*BIMESTRE/i);if(b){out.bim=+b[1];continue}const gr=l.s.match(/^(\d)\s*(ANOS|[º°]\s*ANO)$/i);if(gr){out.grade=gr[0];continue}if(k){if(k!=='aviso'&&/^\d\d\/\d\d\s*[-–]/.test(l.s))k='aviso';(acc[k]=acc[k]||[]).push(l)}}
    for(const q in acc)side[q]=join(acc[q],true);out.weeks.push({days,...side,...(insp?{insp}:{}),after:[]})}
  try{doc.destroy()}catch(e){}return out}
window.PlanoLer={read};
}
