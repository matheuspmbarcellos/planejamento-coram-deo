/* Draws a weekly plan as a PDF in the school's own template (A4 landscape), with pdf-lib.
   A plan: {seg,grade,y,m,bim,weeks:[{days:[{d,off,why,area,con,obj,seq,refs}],apl,aval,casa,aviso}]} */
{
const W=842,H=595,BAND=[21,47,100],GREY=[217,217,217],LINE=[62,72,160],RED=[200,16,16],INK=[20,20,20],YEL=[252,229,122];
const base=new URL('.',document.currentScript.src).href;
let res=null;
const script=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>no(new Error('Não foi possível carregar uma parte do editor.'));document.head.appendChild(s)});
async function load(){if(res)return res;res=(async()=>{const get=async f=>{const r=await fetch(base+f);if(!r.ok)throw new Error('Não foi possível carregar '+f);return r.arrayBuffer()};
  await Promise.all([window.PDFLib?0:script(base+'../vendor/pdf-lib.min.js'),window.fontkit?0:script(base+'fontkit.min.js'),window.qrcode?0:script(base+'qrcode.js')]);
  const[r,b,x,crest]=await Promise.all(['fonts/montserrat-400.ttf','fonts/montserrat-700.ttf','fonts/montserrat-800.ttf','brasao.png'].map(get));return{r,b,x,crest}})().catch(e=>{res=null;throw e});return res}

/* the planners' own convention: "Begin … class by" in bold, what the teacher must make in bold (GOAL worksheets in red) */
const MARKS=[[/\bBegin (?:the )?[A-Z][\w.&/]*(?:[ ,]+(?:&|and|[A-Z][\w/]*))*(?: class)?(?: by)?\b/g,'b'],[/\bGOAL (?:worksheets?|activit(?:y|ies))\b/g,'g'],[/\b[Pp]repare (?:a|an|the) (?:[\w-]+ ){0,3}(?:worksheet|activity)\b[^.;]*\.?/g,'b']];
function runs(text,style,bold){const t=String(text||'').replace(/\r/g,''),st=new Array(t.length).fill(style||'r');if(!style)for(const[re,s]of MARKS)for(const m of t.matchAll(re)){if(s==='b'&&/^Begin/.test(m[0])&&!/class| by$/.test(m[0]))continue;for(let i=m.index;i<m.index+m[0].length;i++)if(st[i]!=='g')st[i]=s}
  if(!style)for(const b of bold||[]){let i=t.indexOf(b);while(i>=0){for(let k=i;k<i+b.length;k++)if(st[k]==='r')st[k]='b';i=t.indexOf(b,i+b.length)}}
  /* paragraphs → words → pieces with one style each */
  const paras=[];let pos=0;for(const line of t.split('\n')){const ws=[];for(const m of line.matchAll(/\S+/g)){const pcs=[];for(let i=0;i<m[0].length;i++){const s=st[pos+m.index+i],l=pcs[pcs.length-1];l&&l.s===s?l.t+=m[0][i]:pcs.push({s,t:m[0][i]})}ws.push(pcs)}paras.push(ws);pos+=line.length+1}
  while(paras.length&&!paras[paras.length-1].length)paras.pop();return paras}

async function build(plan,opt={}){const R=await load(),{PDFDocument,rgb}=PDFLib,doc=await PDFDocument.create();doc.registerFontkit(fontkit);
  const F={r:await doc.embedFont(R.r),b:await doc.embedFont(R.b),x:await doc.embedFont(R.x)};F.g=F.b;const crest=await doc.embedPng(R.crest),C=c=>rgb(c[0]/255,c[1]/255,c[2]/255);
  const okc=new Set(F.r.getCharacterSet()),clean=s=>String(s??'').normalize('NFC').replace(/[\u2610\u25a1]/g,'').replace(/\u2192/g,'-').replace(/[\u00a0\t]/g,' ').replace(/./gu,c=>okc.has(c.codePointAt(0))?c:'');
  const wid=(t,f,s)=>F[f].widthOfTextAtSize(t,s);
  let pg;const rect=(x,y,w,h,fill,line)=>pg.drawRectangle({x,y:H-y-h,width:w,height:h,...(fill?{color:C(fill)}:{}),...(line?{borderColor:C(line),borderWidth:.6}:{})});
  const put=(t,x,y,s,f='r',c=INK)=>{t=clean(t);if(t)pg.drawText(t,{x,y:H-y,size:s,font:F[f],color:C(c)})};
  const mid=(t,x,w,y,s,f,c)=>put(t,x+(w-wid(clean(t),f||'r',s))/2,y,s,f,c);
  /* breaks a text into lines of at most w points; a word wider than the cell is cut */
  function wrap(text,w,s,style,bold){const out=[],sp=wid(' ','r',s);for(const ws of runs(clean(text).replace(/ +\n/g,'\n'),style,bold)){let ln=[],lw=0;const push=last=>{out.push({ws:ln,w:lw,last});ln=[];lw=0};
      for(const pcs of ws){let ww=pcs.reduce((n,p)=>n+wid(p.t,p.s,s),0);if(ww>w){const all=pcs.map(p=>p.t).join('');let cut='';if(ln.length)push(false);for(const ch of all){if(wid(cut+ch,pcs[0].s,s)>w){ln=[[{s:pcs[0].s,t:cut}]];lw=wid(cut,pcs[0].s,s);push(false);cut=''}cut+=ch}ln=[[{s:pcs[0].s,t:cut}]];lw=wid(cut,pcs[0].s,s);continue}
        if(ln.length&&lw+sp+ww>w)push(false);lw+=(ln.length?sp:0)+ww;ln.push(pcs)}push(true)}return out}
  function text(ls,x,y,w,s,al,c){const lh=s*1.27;ls.forEach((l,i)=>{const n=l.ws.length,sp=wid(' ','r',s),ex=al==='j'&&!l.last&&n>1?(w-l.w)/(n-1):0;let cx=al==='c'?x+(w-l.w)/2:x;const by=y+i*lh+s*.95;for(const pcs of l.ws){for(const p of pcs){pg.drawText(p.t,{x:cx,y:H-by,size:s,font:F[p.s],color:C(p.s==='g'?RED:c||INK)});cx+=wid(p.t,p.s,s)}cx+=sp+ex}});return ls.length*lh}
  const page=title=>{pg=doc.addPage([W,H]);rect(0,0,W,84.5,BAND);put(title,15,50,29,'x',[255,255,255]);pg.drawImage(crest,{x:736.8,y:H-15.7-60.5,width:70.8,height:60.5});return pg};
  const dm=d=>d?d.slice(8,10)+'/'+d.slice(5,7):'';const inf=plan.seg==='infantil',gname=(plan.gradeName||plan.grade||'').toUpperCase();

  const X=[13,87,192,319,669],TOP=140,BOT=572,PAD=4.5;
  const cells=(d,s)=>{if(!d.d)return[[],[],[],[]];const st=wrap(dm(d.d)+(d.area?'\n'+d.area:''),X[1]-X[0]-8,s,'r');if(d.off)return[st,[],[],wrap(d.why||'FERIADO',X[4]-X[3]-6,s,'r')];
    return[st,wrap(d.con,X[2]-X[1]-7,s,'r'),wrap(d.obj,X[3]-X[2]-7,s,'r'),wrap(d.seq,X[4]-X[3]-6,s,'',d.bold)]};
  function fit(days){for(let s=9;s>=5.4;s-=.2){const cs=days.map(d=>cells(d,s)),hs=cs.map(c=>Math.max(26,...c.map(l=>l.length*s*1.27+PAD*2)));if(hs.reduce((a,b)=>a+b,0)<=BOT-TOP)return{s,cs,hs}}return null}
  function table(week,days,f,insp){page('PLANO DE AULA SEMANAL');const rows=days.filter(d=>d.d);{const ks=days.map((d,i)=>d.d?i:-1).filter(i=>i>=0);f.cs=ks.map(i=>f.cs[i]);f.hs=ks.map(i=>f.hs[i])}if(week.days.length===days.length)while(rows.length<5&&f.hs.reduce((a,b)=>a+b,0)+26<=BOT-TOP){rows.push({});f.cs.push([[],[],[],[]]);f.hs.push(26)}
    rect(X[0],94,X[4]-X[0],TOP-94,GREY,LINE);['Tema / Data','Conteúdos','','Sequência Didática'].forEach((t,i)=>t&&mid(t,X[i],X[i+1]-X[i],120,9,'b'));['Objetivos de','Aprendizagem','(BNCC e GNB)'].forEach((t,i)=>mid(t,X[2],X[3]-X[2],109+i*11,9,'b'));
    const spare=(BOT-TOP-f.hs.reduce((a,b)=>a+b,0)),want=(BOT-TOP)/Math.max(5,rows.length);/* free height goes first to the short rows, as in the template */
    let hs=[...f.hs],left=spare;while(left>.5){const k=hs.indexOf(Math.min(...hs)),low=hs.filter(h=>h<hs[k]+.01).length,next=Math.min(...hs.filter(h=>h>hs[k]+.01),Infinity),add=Math.min(left/low,next-hs[k]);hs=hs.map(h=>h<hs[k]+.01?h+add:h);left-=add*low}
    let y=TOP;rows.forEach((d,i)=>{const h=hs[i];for(let c=0;c<4;c++){rect(X[c],y,X[c+1]-X[c],h,null,LINE);const ls=f.cs[i][c],th=ls.length*f.s*1.27,w=X[c+1]-X[c],pad=c===3?3:4;if(ls.length)text(ls,X[c]+pad,y+(h-th)/2,w-pad*2,f.s,c===3&&!d.off?'j':'c')}y+=h});
    rect(673,94,W-673,H-94,GREY);put(plan.disc||'INGLÊS',682,117,22,'x');put(gname,682,134,14,'x');put((plan.bim||1)+'º BIMESTRE',682,148.5,14,'x');
    /* the boxes keep the template's heights and lend room to one another when a text is long */
    const note=clean(week.aviso).trim(),bs=[['APLICAÇÃO CRISTÃ',week.apl,122,'r','l',8.2],['COMO AVALIAR A APRENDIZAGEM',week.aval,98,'r','j',7.4],['ATIVIDADE DE CASA',week.casa,94,'b','l',8.2],...(note?[['',note,72,'r','l',0]]:[]),...(insp?[['Inspire-se!','',92,'r','l',11,insp]]:[])],G=5.5,room=590-165-G*(bs.length-1);
    let sz=8,ls,need;for(;;sz-=.3){ls=bs.map(q=>wrap(q[1],q[0]?134:131,sz,q[3]));need=bs.map((q,i)=>q[6]?78:ls[i].length*sz*1.27+(q[0]?25:12));if(sz<4.6||need.reduce((a,b)=>a+b,0)<=room)break}
    const hs2=bs.map((q,i)=>Math.max(q[2],need[i]));let over=hs2.reduce((a,b)=>a+b,0)-room;while(over>.5){const free=hs2.map((h,i)=>h-need[i]),tot=free.reduce((a,b)=>a+Math.max(0,b),0);if(tot<.5)break;const cut=Math.min(over,tot);hs2.forEach((h,i)=>{hs2[i]=h-Math.max(0,free[i])/tot*cut});over-=cut}
    let by=165;bs.forEach((q,i)=>{const h=hs2[i];if(!q[6])rect(683,by,143,h,q[0]?[255,255,255]:YEL);if(q[0])put(q[0],687,by+12.5,q[5],'b');if(q[6]){const m=q[6],k=Math.min(131/m.width,(h-22)/m.height);pg.drawImage(m,{x:683+(143-m.width*k)/2,y:H-by-20-m.height*k,width:m.width*k,height:m.height*k})}text(ls[i],q[0]?687.5:689,by+(q[0]?21:6),q[0]?134:131,sz,q[4],i===2&&/worksheet|goal/i.test(q[1]||'')?RED:INK);by+=h+G})}
  function sheet(week,days,depth=0){const f=fit(days);if(f)return table(week,days,f,insp);
    if(days.length>1){const k=Math.ceil(days.length/2);sheet(week,days.slice(0,k),depth+1);sheet(week,days.slice(k),depth+1);return}
    /* one day that fills more than a page: smallest type, then the rest is cut into a second row */
    const d=days[0],w=d.seq.split(/(?<=[.!?])\s+/),h=Math.ceil(w.length/2);if(w.length<2){const s=5.4,cs=[cells(d,s)];return table(week,days,{s,cs:cs.map(c=>c.map(l=>l.slice(0,60))),hs:[BOT-TOP]},insp)}
    sheet(week,[{...d,seq:w.slice(0,h).join(' ')}],depth+1);sheet(week,[{...d,seq:w.slice(h).join(' ')}],depth+1)}
  const image=async src=>{const u=Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0));return u[0]===0x89?doc.embedPng(u):doc.embedJpg(u)};
  async function refs(week){page('REFERÊNCIAS');const w=146,g=16,x0=(W-(w*5+g*4))/2;for(let i=0;i<5;i++){const d=week.days[i]||{},x=x0+i*(w+g);rect(x,94,w,56,GREY,LINE);rect(x,150,w,430,null,LINE);if(!d.d)continue;mid(dm(d.d),x,w,117,8,'b');text(wrap(d.area,w-12,7.4,'r').slice(0,3),x+6,121,w-12,7.4,'c');
      let y=160;const list=d.off?[]:d.refs||[],room=()=>572-y;for(const r of list){const cap=wrap(r.cap,w-14,7,'r').slice(0,3),ch=cap.length*9+8;if(room()<ch+40)break;const max=Math.min(room()-ch,410/list.length-ch);
        if(r.k==='img'){let im;try{im=await image(r.src)}catch(e){continue}const k=Math.min((w-16)/im.width,max/im.height),iw=im.width*k,ih=im.height*k;pg.drawImage(im,{x:x+(w-iw)/2,y:H-y-ih,width:iw,height:ih});y+=ih+3}
        else if(r.url){const q=qrcode(0,'M');q.addData(unescape(encodeURIComponent(r.url)));q.make();const n=q.getModuleCount(),sz=Math.min(92,max),m=sz/n,qx=x+(w-sz)/2;for(let a=0;a<n;a++)for(let b=0;b<n;b++)if(q.isDark(a,b))pg.drawRectangle({x:qx+b*m,y:H-y-(a+1)*m,width:m+.05,height:m+.05,color:C([0,0,0])});y+=sz+3}
        y+=text(cap,x+7,y,w-14,7,'c')+9}}}
  function notes(){page('PLANO DE AULA SEMANAL');rect(13,94,130,50,GREY,LINE);rect(143,94,686,50,GREY,LINE);mid('Data',13,130,122,9,'b');mid('Observações',143,686,122,9,'b');for(let i=0;i<5;i++){rect(13,144+i*87,130,87,null,LINE);rect(143,144+i*87,686,87,null,LINE)}}
  function feedback(){page('FEEDBACK');rect(13,94,574,50,GREY,LINE);rect(587,94,242,50,GREY,LINE);put('Teacher:',25,122,9.5,'b');put('Date:',606,122,9.5,'b');const ln=(x,y,w)=>pg.drawLine({start:{x,y:H-y},end:{x:x+w,y:H-y},thickness:.8,color:C(INK)});ln(80,124,455);[[645,0],[695,0],[745,0]].forEach(([x])=>ln(x,124,38));put('/',686,123,14);put('/',736,123,14);
    ['Did the planned activities work well this month?','Were the children engaged in the activities?','Were you able to teach your lessons in English?','Do you feel you had all the resources needed to teach effectively this month?'].forEach((q,i)=>{const y=190+i*104,t=(i+1)+'. '+q+'  ';put(t,35,y,10);let x=35+wid(t,'r',10)+4;for(const a of['Yes','No']){rect(x,y-7,7,7,null,INK);put(a,x+11,y,10);x+=38}put(i===3?'If no, what would have helped? Comment.':'Comment.',44,y+15,10);ln(37,y+42,770);ln(37,y+70,770)})}
  let insp=null;const only=opt.week;let first=null;const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));for(let i=0;i<plan.weeks.length;i++){if(only!=null&&i!==only)continue;const w=plan.weeks[i];insp=null;if(w.insp&&opt.part!=='refs')try{insp=await image(w.insp)}catch(e){}if(opt.part!=='refs')sheet(w,w.days);if(opt.part!=='plan'){if(first==null)first=doc.getPageCount();
      /* pages of notes that came in the original PDF go in as they are */
      if(w.keep){const o=await PDFDocument.load(b64(w.keep));for(const p of await doc.copyPages(o,o.getPageIndices()))doc.addPage(p)}else if(inf)await refs(w);else notes()}}
  if(inf&&only==null)feedback();doc.setTitle(opt.title||'Plano semanal');doc.setLanguage('pt-BR');return{bytes:await doc.save(),pages:doc.getPageCount(),refsAt:first}}
/* some pages of a PDF, as a small PDF in base64 */
async function pick(bytes,ns){await load();const o=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true}),d=await PDFLib.PDFDocument.create();for(const p of await d.copyPages(o,ns.map(n=>n-1)))d.addPage(p);return d.saveAsBase64()}
window.PlanoPdf={build,load,runs,pick};
}
