/* Módulo de Artes: plano de aulas por turma, só para consulta, com o material de apoio de cada aula.
   A única coisa que se escreve aqui são observações (coll 'obs'). O conteúdo fica no banco (coll 'artes', um registro
   por turma) e as imagens no bucket privado 'arquivos' (artes/ e thumbs/artes/); nada do plano fica no site público.
   index.html chama: ArtesModulo(kit) -> {view, after}. Endereços: #artes, #artes/<turma>, #artes/<turma>/<aula>. */
window.ArtesModulo=function(K){
const {S,esc,I,LS}=K,GR=[1,2,3,4,5];
const A={docs:null,busy:false,err:'',key:'',g:0,l:0,want:null,pos:{},url:{},signing:new Set(),draft:{},edit:null,say:'',v:null};
const pl=(n,s,p)=>n+' '+(n===1?s:p);
const gl=g=>g+'º ano';
const doc=g=>A.docs?.find(d=>d.grade===g);
const lessons=d=>d.modules.flatMap(m=>m.lessons.map(l=>({...l,m})));
const own=(d,n)=>d.images.filter(x=>!x.hist&&x.from<=n&&n<=x.to);
const hist=(d,n)=>d.images.filter(x=>x.hist&&x.from<=n&&n<=x.to);
const obsOf=k=>(S.obs||[]).filter(o=>o.lesson===k).sort((a,b)=>(a.at||0)-(b.at||0));
const obsG=g=>(S.obs||[]).filter(o=>String(o.lesson).startsWith(g+'-')).sort((a,b)=>(b.at||0)-(a.at||0));
const thumb=x=>'thumbs/artes/'+x.p,full=x=>'artes/'+x.p;
const urlOf=p=>{const u=A.url[p];return u&&u.exp>Date.now()?u.u:''};

/* ---------- dados ---------- */
async function load(){if(A.busy)return;A.busy=true;A.err='';
  try{const {data,error}=await K.sb().from('docs').select('id,data').eq('coll','artes');if(error)throw error;
    A.docs=data.map(r=>({...r.data,id:r.id})).filter(d=>GR.includes(d.grade)&&Array.isArray(d.modules)&&Array.isArray(d.images)).sort((a,b)=>a.grade-b.grade)}
  catch(e){A.err='Não foi possível abrir o plano de Artes. Verifique a conexão.'}
  A.busy=false;K.render()}
async function sign(paths){const need=[...new Set(paths)].filter(p=>!(A.url[p]?.exp>Date.now()+3600e3)&&!A.signing.has(p));if(!need.length)return;
  need.forEach(p=>A.signing.add(p));let got=false;
  try{for(let i=0;i<need.length;i+=100){const {data}=await K.sb().storage.from('arquivos').createSignedUrls(need.slice(i,i+100),43200);
    for(const r of data||[])if(r.signedUrl&&!r.error){A.url[r.path]={u:r.signedUrl,exp:Date.now()+43000e3};got=true}}}catch(e){}
  /* o que falhou só tenta de novo daqui a pouco, para não ficar pedindo sem parar */
  setTimeout(()=>need.forEach(p=>A.signing.delete(p)),got?0:15000);
  if(got){fillImgs();if(A.v)showV()}}
/* troca só as imagens, sem redesenhar a tela (não perde a posição nem o texto que está sendo escrito) */
function fillImgs(){for(const el of document.querySelectorAll('img[data-ap]')){const u=urlOf(el.dataset.ap);if(u&&el.getAttribute('src')!==u)el.src=u}}

/* ---------- endereço ---------- */
function where(){const m=location.hash.match(/^#artes(?:\/(\d))?(?:\/(\d{1,2}))?$/)||[];let g=Number(m[1])||0,l=Number(m[2])||0;
  if(!doc(g)){const mine=(K.me()?.grades||[]).map(x=>Number(String(x).match(/^(\d)º/)?.[1])).find(x=>doc(x));
    g=[Number(LS.get('genebra-artes-turma')),mine,A.docs[0].grade].find(x=>doc(x));l=0}
  if(l&&!lessons(doc(g)).some(x=>x.n===l))l=0;return{g,l}}

/* ---------- telas ---------- */
function img(x,cls){const p=thumb(x),u=urlOf(p);return`<img class="${cls||''}" data-ap="${esc(p)}" ${u?`src="${esc(u)}"`:''} alt="${esc(name(x))}" width="${x.w}" height="${x.h}" decoding="async">`}
const name=x=>x.cap||(x.hist?'História da arte':'Imagem da aula '+x.from);
function view(){
  if(A.err)return`<section class="box ar-msg"><p>${esc(A.err)}</p><button class="btn" data-ar="reload">${I('rotate-ccw')}Tentar de novo</button></section>`;
  if(!A.docs){load();return'<p class="sr">Carregando…</p><div class="skel"><i></i><i></i><i></i></div>'}
  if(!A.docs.length)return`<div class="bar"><h2>Artes</h2></div>${K.isTI()?impBox():`<section class="box ar-msg"><p>O plano de aulas de Artes ainda não foi carregado no portal.</p></section>`}`;
  const w=where(),key=w.l?`#artes/${w.g}/${w.l}`:`#artes/${w.g}`;
  if(location.hash!==key)history.replaceState(null,'',key);
  if(key!==A.key){const back=!w.l&&A.l&&A.g===w.g;A.want=back?(A.pos[key]||0):null;A.key=key;A.g=w.g;A.l=w.l;A.edit=null;LS.set('genebra-artes-turma',w.g);if(w.l)LS.set('genebra-artes-aula-'+w.g,w.l)}
  const d=doc(w.g);sign(d.images.map(thumb));
  return w.l?vLesson(d,w.l):vGrade(d)}

function vGrade(d){const g=d.grade,last=lessons(d).find(x=>x.n===Number(LS.get('genebra-artes-aula-'+g))),ob=obsG(g);
  return`<div class="ar">
  <nav class="ar-turmas" aria-label="Turma">${A.docs.map(x=>{const n=obsG(x.grade).length;return`<a href="#artes/${x.grade}" ${x.grade===g?'aria-current="page"':''}>${gl(x.grade)}${n?`<span class="ar-n" title="${pl(n,'observação','observações')}">${I('message-square')}${n}</span>`:''}</a>`}).join('')}</nav>
  <header class="ar-head"><p class="kick">Artes · ${gl(g)}</p><h2>${esc(d.question)}</h2><p class="ar-sub">${pl(lessons(d).length,'aula','aulas')} em ${pl(d.modules.length,'módulo','módulos')}. Toque em uma aula para ver o que fazer, o que separar e as imagens.</p></header>
  ${last?`<a class="ar-cont" href="#artes/${g}/${last.n}">${I('bookmark')}<span><small>Você parou aqui</small><b>Aula ${last.n}: ${esc(last.title)}</b></span>${I('chevron-right')}</a>`:''}
  ${d.modules.map(m=>`<section class="ar-mod"><header><h3>Módulo ${esc(m.n)}: ${esc(m.title)}</h3><span>Aulas ${m.from} a ${m.to}</span></header><ol>${m.lessons.map(l=>row(d,l)).join('')}</ol></section>`).join('')}
  ${ob.length?`<section class="ar-mod"><header><h3>Observações do ${gl(g)}</h3><span>${ob.length}</span></header><ol>${ob.slice(0,A.allObs===g?999:5).map(o=>`<li><a class="ar-row ar-orow" href="#artes/${g}/${Number(o.lesson.split('-')[1])}"><span class="ar-num">${Number(o.lesson.split('-')[1])}</span><span class="ar-t"><b>${esc(o.text)}</b><small>${esc(K.mName(o.by))} · ${esc(K.fmtT(o.at))}</small></span>${I('chevron-right')}</a></li>`).join('')}</ol>${ob.length>5&&A.allObs!==g?`<button class="btn ghost sm" data-ar="allobs">Ver todas (${ob.length})</button>`:''}</section>`:''}
  </div>`}
function row(d,l){const im=own(d,l.n),n=obsOf(d.grade+'-'+l.n).length;
  return`<li><a class="ar-row" href="#artes/${d.grade}/${l.n}"><span class="ar-num">${l.n}</span><span class="ar-t"><b>${esc(l.title)}</b>${l.tech?`<small>${esc(l.tech)}</small>`:''}</span>
  <span class="ar-pics">${im.slice(0,3).map(x=>img(x)).join('')}${im.length>3?`<i>+${im.length-3}</i>`:''}</span>${n?`<span class="ar-n" title="${pl(n,'observação','observações')}">${I('message-square')}${n}</span>`:''}${I('chevron-right')}</a></li>`}

function vLesson(d,n){const g=d.grade,ls=lessons(d),l=ls.find(x=>x.n===n),m=l.m,im=own(d,n),hi=hist(d,n),all=[...im,...hi],pv=ls.find(x=>x.n===n-1),nx=ls.find(x=>x.n===n+1),ob=obsOf(g+'-'+n);
  const grid=(xs,off)=>`<div class="ar-grid">${xs.map((x,i)=>`<button class="ar-pic ${x.h>x.w?'tall':''}" data-ar="pic" data-i="${off+i}" aria-label="Abrir: ${esc(name(x))}">${img(x)}${x.cap?`<span>${esc(x.cap)}</span>`:''}</button>`).join('')}</div>`;
  const step=(x,cls)=>x?`<a class="btn ghost sm ${cls}" href="#artes/${g}/${x.n}" title="${esc(x.title)}">${cls==='pv'?I('arrow-left'):''}Aula ${x.n}${cls==='nx'?I('arrow-right'):''}</a>`:'';
  const info=(h,t)=>t?`<h4>${h}</h4><p>${esc(t)}</p>`:'';
  return`<div class="ar ar-lesson">
  <div class="ar-nav"><a class="btn ghost sm" href="#artes/${g}">${I('layout-list')}Aulas do ${gl(g)}</a><span></span>${step(pv,'pv')}${step(nx,'nx')}</div>
  <header class="ar-head"><p class="kick">Artes · ${gl(g)} · Módulo ${esc(m.n)}</p><h2>Aula ${n}: ${esc(l.title)}</h2>${l.ask?`<p class="ar-ask"><b>Pergunta da aula</b>${esc(l.ask)}</p>`:''}
  <div class="btns">${all.length?`<button class="btn" data-ar="pic" data-i="0">${I('presentation')}Mostrar imagens para a turma (${all.length})</button><button class="btn ghost" data-ar="pdf">${I('download')}Baixar imagens em PDF</button>`:''}</div></header>
  <div class="ar-cols">
   <div class="ar-a">
   <section class="box ar-do"><h3>O que fazer na aula</h3><ol>${l.steps.map((s,i)=>`<li><span class="ar-num">${i+1}</span><div><h4>${esc(s.h)}</h4><p>${esc(s.t)}</p></div></li>`).join('')}</ol></section>
   <section class="box ar-sup"><h3>Material de apoio</h3>${im.length?grid(im,0):`<p class="hint">Esta aula não tem imagem própria no material de apoio.${hi.length?' Veja abaixo as de história da arte do módulo.':''}</p>`}
    ${m.history||hi.length?`<h4 class="ar-hh">História da arte no módulo ${esc(m.n)}</h4><p>${esc(m.history)}</p>${hi.length?grid(hi,im.length):''}`:''}</section>
   <section class="box ar-obs" id="arObs"><h3>Observações${ob.length?` (${ob.length})`:''}</h3>${ob.length?`<ul>${ob.map(obsHtml).join('')}</ul>`:''}
    <form data-arf="new"><label for="arNew">Escreva uma observação sobre esta aula, se precisar</label><textarea id="arNew" name="text" maxlength="2000" rows="3" required>${esc(A.draft[g+'-'+n]||'')}</textarea><p class="hint">A coordenação e os professores veem as observações. O plano da aula não muda.</p><button class="btn">${I('send')}Enviar observação</button></form></section>
   </div>
   <div class="ar-b">
   <section class="box ar-prep"><h3>${I('package-check')}Separe antes da aula</h3><ul>${l.materials.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>${l.tech?`<h4>Técnica</h4><p>${esc(l.tech)}</p>`:''}</section>
   <section class="box ar-goal"><h3>Objetivos</h3><ul>${l.goals.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>${l.bncc?.length?`<h4>BNCC</h4><p class="ar-bncc">${l.bncc.map(x=>`<span>${esc(x)}</span>`).join('')}</p>`:''}</section>
   <section class="box ar-info"><h3>Vale para as aulas ${m.from} a ${m.to}</h3>${info('Aplicação cristã',m.faith)}${info('O que avaliar',m.eval)}${info('Produto do portfólio',m.product)}${info('Rotina',m.routine)}</section>
   </div>
  </div>
  <div class="ar-nav end">${step(pv,'pv')}<span></span>${step(nx,'nx')}</div></div>`}
function obsHtml(o){const mine=o.by===K.me()?.id;
  if(mine&&A.edit===o.id)return`<li><form data-arf="edit" data-id="${esc(o.id)}"><label class="sr" for="arEdit">Editar observação</label><textarea id="arEdit" name="text" maxlength="2000" rows="3" required>${esc(A.draft[o.id]??o.text)}</textarea><div class="btns"><button class="btn sm">${I('check')}Salvar</button><button type="button" class="btn ghost sm" data-ar="unedit">Cancelar</button></div></form></li>`;
  return`<li><p class="ar-otext">${esc(o.text)}</p><small>${esc(K.mName(o.by))} · ${esc(K.fmtT(o.at))}${o.editedAt?' · editada':''}</small>${mine?`<span class="ar-oact"><button class="linkbtn" data-ar="edit" data-id="${esc(o.id)}">Editar</button><button class="linkbtn" data-ar="del" data-id="${esc(o.id)}">Apagar</button></span>`:''}</li>`}

function after(fid,pos){fillImgs();if(fid==='arNew'||fid==='arEdit'){const el=document.getElementById(fid);if(el){el.focus({preventScroll:true});try{el.setSelectionRange(pos,pos)}catch(e){}}}
  if(A.want!=null){const y=A.want;A.want=null;window.scrollTo(0,y)}}

/* ---------- imagens em tela grande ---------- */
function openV(i){const d=doc(A.g);if(!d||!A.l)return;const xs=[...own(d,A.l),...hist(d,A.l)];if(!xs[i])return;
  A.v={xs,i,z:false};sign(xs.map(full));
  const el=document.createElement('div');el.id='artv';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Imagens da aula');
  el.innerHTML=`<div class="av-top"><p id="avT" aria-live="polite"></p><button data-ar="zoom" id="avZ">${I('zoom-in')}<span>Ampliar</span></button><button data-ar="fs" id="avF">${I('maximize')}<span>Tela cheia</span></button><button data-ar="vclose" id="avX">${I('x')}<span>Fechar</span></button></div>
  <div class="av-box" id="avB"><img id="avI" alt="" draggable="false"></div><button class="av-ar l" data-ar="prev" aria-label="Imagem anterior">${I('chevron-left')}</button><button class="av-ar r" data-ar="next" aria-label="Próxima imagem">${I('chevron-right')}</button>`;
  document.body.appendChild(el);document.body.classList.add('av-on');if(!document.fullscreenEnabled)document.getElementById('avF').hidden=true;
  /* o botão "voltar" do celular fecha a imagem e deixa a pessoa na mesma aula */
  history.pushState({av:1},'');showV();K.icons();document.getElementById('avX').focus({preventScroll:true});
  let x0=null;const b=document.getElementById('avB');
  b.addEventListener('touchstart',e=>{x0=e.touches.length===1&&!A.v?.z?e.touches[0].clientX:null},{passive:true});
  b.addEventListener('touchend',e=>{if(x0==null)return;const dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>50)go(dx<0?1:-1)},{passive:true})}
function showV(){const v=A.v,el=document.getElementById('avI');if(!v||!el)return;const x=v.xs[v.i],u=urlOf(full(x))||urlOf(thumb(x));
  if(u&&el.getAttribute('src')!==u)el.src=u;el.alt=name(x);
  document.getElementById('avT').innerHTML=`<b>${esc(name(x))}</b><span>${v.i+1} de ${v.xs.length}</span>`;
  document.getElementById('avB').classList.toggle('z',v.z);document.querySelector('#avZ span').textContent=v.z?'Ajustar':'Ampliar';
  document.querySelector('#artv .av-ar.l').disabled=v.i===0;document.querySelector('#artv .av-ar.r').disabled=v.i===v.xs.length-1;
  const nx=v.xs[v.i+1]&&urlOf(full(v.xs[v.i+1]));if(nx)new Image().src=nx}
function go(k){const v=A.v;if(!v||!v.xs[v.i+k])return;v.i+=k;v.z=false;showV()}
function zoom(cx,cy){const v=A.v,b=document.getElementById('avB');if(!v)return;const r=b.getBoundingClientRect(),fx=cx==null?.5:(cx-r.left)/r.width,fy=cy==null?.5:(cy-r.top)/r.height;v.z=!v.z;showV();
  if(v.z){b.scrollLeft=(b.scrollWidth-b.clientWidth)*fx;b.scrollTop=(b.scrollHeight-b.clientHeight)*fy}}
function shutV(){const v=A.v;if(!v)return;A.v=null;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});document.getElementById('artv')?.remove();document.body.classList.remove('av-on');
  document.querySelector(`.ar-pic[data-i="${v.i}"]`)?.focus({preventScroll:true})}
const closeV=()=>{if(history.state?.av)history.back();else shutV()};
window.addEventListener('popstate',()=>{if(A.v)shutV()});
document.addEventListener('keydown',e=>{if(!A.v)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeV()}else if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();go(1)}else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();go(-1)}
  else if(e.key==='Tab'){const f=[...document.querySelectorAll('#artv button:not([hidden]):not(:disabled)')],i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}},true);

async function pdf(btn){const d=doc(A.g),n=A.l,xs=[...own(d,n),...hist(d,n)],old=btn.innerHTML;btn.disabled=true;btn.textContent='Preparando…';
  try{await sign(xs.map(full));await K.loadPdfLib();const P=await window.PDFLib.PDFDocument.create();
    for(const x of xs){const r=await fetch(urlOf(full(x)));if(!r.ok)throw 0;const im=await P.embedJpg(await r.arrayBuffer()),t=x.h>x.w,W=t?595:842,H=t?842:595,k=Math.min(W/im.width,H/im.height),pg=P.addPage([W,H]);pg.drawImage(im,{x:(W-im.width*k)/2,y:(H-im.height*k)/2,width:im.width*k,height:im.height*k})}
    await K.download(new Blob([await P.save()],{type:'application/pdf'}),`Artes - ${d.grade}o ano - Aula ${n}.pdf`)}
  catch(e){K.toast('Não foi possível baixar agora. Tente de novo.')}
  btn.disabled=false;btn.innerHTML=old}

/* ---------- carregar o pacote (só TI) ---------- */
const impBox=()=>`<section class="box ar-msg"><h3>${I('package-open')} Carregar o plano de Artes</h3><p>Escolha o arquivo <b>artes-pacote.zip</b>. Ele traz as aulas das cinco turmas e as imagens de apoio. Só precisa fazer isto uma vez.</p><form class="f" data-arf="imp"><label>Pacote (.zip)<input type="file" name="pkg" accept=".zip,application/zip" required></label><p class="hint" id="arImp" role="status">${esc(A.say)}</p><button class="btn">${I('upload')}Carregar</button></form></section>`;
async function imp(file){const say=t=>{A.say=t;const e=document.getElementById('arImp');if(e)e.textContent=t};say('Abrindo o pacote…');
  const zip=await(await K.loadZipLib()).loadAsync(file),mf=zip.file('manifest.json'),man=mf&&JSON.parse(await mf.async('string'));
  if(man?.kind!=='artes'||man.version!==1||!Array.isArray(man.docs))throw new Error('Este arquivo não é o pacote de Artes.');
  const docs=man.docs.filter(d=>/^g[1-5]$/.test(d.id)&&d.data?.modules&&d.data?.images);if(docs.length!==man.docs.length)throw new Error('O pacote está danificado.');
  const todo=docs.flatMap(d=>d.data.images).flatMap(x=>[['files/'+x.p,full(x)],['thumbs/'+x.p,thumb(x)]]);
  if(todo.some(([p])=>!/^(files|thumbs)\/p\d{3}\.jpg$/.test(p)||!zip.file(p)))throw new Error('O pacote está incompleto: falta imagem.');
  const b=K.sb().storage.from('arquivos');let i=0,n=0,bad=0;
  await Promise.all([1,2,3,4].map(async()=>{while(i<todo.length){const [p,to]=todo[i++];const {error}=await b.upload(to,await zip.file(p).async('arraybuffer'),{upsert:true,contentType:'image/jpeg'}).catch(e=>({error:e}));if(error)bad++;else say(`Enviando imagens: ${++n} de ${todo.length}`)}}));
  if(bad)throw new Error(`${pl(bad,'imagem não entrou','imagens não entraram')}. Toque em Carregar de novo.`);
  const {error}=await K.sb().from('docs').upsert(docs.map(d=>({coll:'artes',id:d.id,data:d.data})));if(error)throw new Error(error.message);
  A.docs=null;A.say='';K.toast('Plano de Artes carregado');K.render()}

/* ---------- ações ---------- */
document.addEventListener('click',async e=>{if(e.target.id==='avI')return zoom(e.clientX,e.clientY);const b=e.target.closest('[data-ar]');if(!b)return;const a=b.dataset.ar;
  if(a==='reload'){A.err='';A.docs=null;K.render()}
  else if(a==='pic')openV(Number(b.dataset.i));
  else if(a==='vclose')closeV();else if(a==='prev')go(-1);else if(a==='next')go(1);else if(a==='zoom')zoom();
  else if(a==='fs'){if(document.fullscreenElement)document.exitFullscreen();else document.getElementById('artv').requestFullscreen().catch(()=>K.toast('Este aparelho não abre em tela cheia.'))}
  else if(a==='pdf')pdf(b);
  else if(a==='allobs'){A.allObs=A.g;K.render()}
  else if(a==='edit'){A.edit=b.dataset.id;delete A.draft[A.edit];K.render()}
  else if(a==='unedit'){A.edit=null;K.render()}
  else if(a==='del'){const o=(S.obs||[]).find(x=>x.id===b.dataset.id);if(!o)return;const {id,...data}=o;if(await K.save('obs/'+id,null,'delete'))K.toast('Observação apagada',()=>K.save('obs/'+id,data,'set'))}});
document.addEventListener('input',e=>{if(e.target.id==='arNew')A.draft[A.g+'-'+A.l]=e.target.value;else if(e.target.id==='arEdit')A.draft[A.edit]=e.target.value});
document.addEventListener('submit',async e=>{const f=e.target.closest('[data-arf]');if(!f)return;e.preventDefault();e.stopImmediatePropagation();const k=f.dataset.arf,btn=f.querySelector('.btn');
  if(btn.disabled)return;btn.disabled=true;
  try{if(k==='imp')return await imp(f.elements.pkg.files[0]);
    const text=f.elements.text.value.trim();if(!text)return;
    if(k==='new'){const key=A.g+'-'+A.l;if(await K.save('obs/'+K.nid('o'),{lesson:key,text,by:K.me().id,at:Date.now()},'set')){delete A.draft[key];const el=document.getElementById('arNew');if(el)el.value='';K.toast('Observação enviada');K.render()}}
    else{const id=f.dataset.id;if(await K.save('obs/'+id,{text,editedAt:Date.now()},'update')){delete A.draft[id];A.edit=null;K.toast('Observação salva');K.render()}}}
  catch(x){if(k==='imp'){A.say=x.message||'Não foi possível carregar.';const s=document.getElementById('arImp');if(s)s.textContent=A.say}else K.toast('Não foi possível salvar. Tente de novo.')}
  finally{btn.disabled=false}},true);
window.addEventListener('scroll',()=>{if(location.hash===A.key&&!A.v&&A.want==null)A.pos[A.key]=window.scrollY},{passive:true});
return{view,after}};
