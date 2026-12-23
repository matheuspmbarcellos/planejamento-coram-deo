/* Reads a weekly plan PDF made in the school's template back into days and fields, to start a new plan from it.
   The table lines are found in the drawn page, so each cell keeps its own text. */
{
const HEADS=[[/^APLICA[ÇC][ÃA]O/i,'apl'],[/^COMO AVALIAR/i,'aval'],[/^(ATIVIDADES? DE CASA|HOMEWORK$)/i,'casa'],[/^OBSERVA[ÇC][ÕO]ES\s*:?/i,'aviso'],[/^(DATAS? IMPORTANTES?|LEMBRETES?|ROTINA|INSPIRE)/i,'x']];
function grid(cv,S){const x=cv.getContext('2d',{willReadFrequently:true}),w=cv.width,h=cv.height,d=x.getImageData(0,0,w,h).data;
  /* the template's thin blue-violet lines */
  const blue=(i,j)=>{const k=(j*w+i)*4,r=d[k],g=d[k+1],b=d[k+2];return b>r+25&&b>g+20&&b>90&&!(r<40&&g<60&&b<115)};
  const near=(a,t)=>{const o=[];for(const v of a)if(!o.length||v-o[o.length-1]>t)o.push(v);return o};
  let lx=-1,best=0;for(let i=3*S;i<40*S;i++){let n=0;for(let j=100*S;j<570*S;j+=2)if(blue(i,j))n++;if(n>best){best=n;lx=i}}if(best<60*S)return null;
  const ys=[];for(let j=88*S;j<h-2;j++){let n=0;for(let i=lx+3*S;i<lx+60*S;i+=2)if(blue(i,j))n++;if(n>57*S/2*.7)ys.push(j)}const Y=near(ys,4*S);if(Y.length<3)return null;
  const xs=[],y0=Y[1]+2,y1=Y[Y.length-1]-2;for(let i=lx;i<w*.86;i++){let n=0,t=0;for(let j=y0;j<y1;j+=2){t++;if(blue(i,j))n++}if(n>t*.6)xs.push(i)}const X=near(xs,8*S);
  return X.length>=5?{X:X.map(v=>v/S),Y:Y.map(v=>v/S)}:null}
const join=(ls,para)=>{let s='',p=null;for(const l of ls){s+=(p?(para&&l.y-p.y>p.h*1.9?'\n':' '):'')+l.s;p=l}return s.replace(/ {2,}/g,' ').trim()};
async function read(data,{pdfjs,lines}){const doc=await pdfjs.getDocument({data}).promise,out={weeks:[],grade:'',bim:0};
  for(let n=1;n<=Math.min(doc.numPages,40);n++){const pg=await doc.getPage(n),v=pg.getViewport({scale:1}),tc=await pg.getTextContent();
    const its=tc.items.filter(t=>t.str&&t.str.trim()).map(t=>{const[x,y]=v.convertToViewportPoint(t.transform[4],t.transform[5]);return{x,y,w:t.width,h:t.height||8,s:t.str}});
    if(!its.some(t=>/^Sequ[êe]ncia/i.test(t.s.trim())))continue;
    const S=2,vp=pg.getViewport({scale:S}),cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;await pg.render({canvasContext:cv.getContext('2d',{willReadFrequently:true}),viewport:vp}).promise;const g=grid(cv,S);cv.width=0;if(!g)continue;
    const[X,Y]=[g.X,g.Y],days=[];for(let r=1;r+1<Y.length;r++){const cell=c=>lines(its.filter(t=>t.y>Y[r]&&t.y<=Y[r+1]+1&&t.x+t.w/2>X[c]&&t.x+t.w/2<X[c+1]));const a=cell(0),m=a.map(l=>l.s).join(' ').replace(/(\d)\s+(?=\d?\/)/,'$1').match(/(\d{1,2})\s*\/+\s*(\d{1,2})/);if(!m)continue;
      const area=join(a).replace(/(\d)\s+(?=\d?\/)/,'$1').replace(/\d{1,2}\s*\/+\s*\d{1,2}/,'').replace(/^[\s.;-]+|[\s.;]+$/g,''),con=join(cell(1)),obj=join(cell(2)),seq=join(cell(3),true),off=/^\W*(feriado|recesso|carnaval|emenda)\W*$/i.exec(seq||con);
      days.push({day:+m[1],month:+m[2],area,con:off?'':con,obj:off?'':obj,seq:off?'':seq,off:!!off,why:off?(seq||con):''})}
    const side={apl:'',aval:'',casa:'',aviso:''};let k='';const sl=lines(its.filter(t=>t.x>X[4]+2)),acc={};for(const l of sl){const t=HEADS.find(([re])=>re.test(l.s));if(t){k=t[1];const r=k==='aviso'?l.s.replace(t[0],'').trim():'';if(r)(acc[k]=acc[k]||[]).push({...l,s:r});continue}if(/APRENDIZAGEM$/.test(l.s)&&l.s===l.s.toUpperCase())continue;const b=l.s.match(/(\d)\s*[º°]\s*BIMESTRE/i);if(b){out.bim=+b[1];continue}const gr=l.s.match(/^(\d)\s*(ANOS|[º°]\s*ANO)$/i);if(gr){out.grade=gr[0];continue}if(k&&k!=='x'){if(/^\d\d\/\d\d\s*[-–]/.test(l.s)){k='x';continue}(acc[k]=acc[k]||[]).push(l)}}
    for(const q in acc)side[q]=join(acc[q],true);out.weeks.push({days,...side})}
  try{doc.destroy()}catch(e){}return out}
window.PlanoLer={read};
}
