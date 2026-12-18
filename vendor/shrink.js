/* Diminui PDFs e imagens antes do envio, mantendo qualidade de impressão (300 dpi).
   Só mexe nas fotos/ilustrações maiores do que a página precisa; texto e desenhos vetoriais ficam intactos.
   Precisa de window.PDFLib (vendor/pdf-lib.min.js). Se algo der errado, devolve null e o original é enviado. */
(function(){
const DPI=300, MIN_GAIN=0.9;
const canvasOf=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const toBlob=(c,type,q)=>new Promise(r=>c.toBlob(r,type,q));
async function inflate(bytes){const s=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));return new Uint8Array(await new Response(s).arrayBuffer())}
async function deflate(bytes){const s=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));return new Uint8Array(await new Response(s).arrayBuffer())}
function unPredict(data,w,comps,pred){ // PNG predictors (Predictor >= 10)
  if(pred<10)return data;const bpp=comps,row=w*comps,out=new Uint8Array(row*Math.floor(data.length/(row+1)));let prev=new Uint8Array(row);
  for(let y=0,ip=0,op=0;op<out.length;y++){const ft=data[ip++],cur=out.subarray(op,op+row);
    for(let x=0;x<row;x++){const raw=data[ip++],a=x>=bpp?cur[x-bpp]:0,b=prev[x],c=x>=bpp?prev[x-bpp]:0;let v;
      if(ft===0)v=raw;else if(ft===1)v=raw+a;else if(ft===2)v=raw+b;else if(ft===3)v=raw+((a+b)>>1);
      else{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);v=raw+(pa<=pb&&pa<=pc?a:pb<=pc?b:c)}
      cur[x]=v&255}
    prev=cur;op+=row}
  return out}
async function shrinkPdf(file,onStep){
  const L=window.PDFLib;if(!L)return null;const {PDFDocument,PDFName,PDFRawStream,PDFArray,PDFNumber,PDFRef}=L;
  const N=n=>PDFName.of(n);
  const doc=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false});const ctx=doc.context;
  const look=o=>o instanceof PDFRef?ctx.lookup(o):o;
  const num=o=>{o=look(o);return o instanceof PDFNumber?o.asNumber():Number(o?.asNumber?.()??NaN)};
  let maxSide=0;for(const p of doc.getPages()){const {width,height}=p.getSize();maxSide=Math.max(maxSide,width,height)}
  const maxPx=Math.ceil((maxSide||842)/72*DPI);
  const masks=new Set(),imgs=[];
  for(const [ref,o] of ctx.enumerateIndirectObjects()){if(!(o instanceof PDFRawStream))continue;const d=o.dict;
    const sm=d.get(N('SMask'));if(sm instanceof PDFRef)masks.add(sm.toString());
    if(d.get(N('Subtype'))===N('Image'))imgs.push([ref,o])}
  const todo=imgs.filter(([r,o])=>!masks.has(r.toString())&&o.contents.length>150*1024);
  let done=0,changed=0;
  for(const [ref,o] of todo){onStep&&onStep(++done,todo.length);
    try{const d=o.dict;let f=look(d.get(N('Filter')));if(f instanceof PDFArray){if(f.size()!==1)continue;f=look(f.get(0))}
      if(d.get(N('ImageMask'))||d.get(N('Decode'))||num(d.get(N('BitsPerComponent')))!==8)continue;
      let cs=look(d.get(N('ColorSpace'))),comps=0;
      if(cs===N('DeviceRGB'))comps=3;else if(cs===N('DeviceGray'))comps=1;
      else if(cs instanceof PDFArray&&look(cs.get(0))===N('ICCBased')){const n=num(look(cs.get(1))?.dict?.get(N('N')));if(n===3||n===1)comps=n}
      if(!comps)continue; // CMYK, Indexed, etc.: deixa como está
      const w=num(d.get(N('Width'))),h=num(d.get(N('Height')));if(!w||!h)continue;
      const sc=Math.min(1,maxPx/Math.max(w,h)),nw=Math.max(1,Math.round(w*sc)),nh=Math.max(1,Math.round(h*sc));
      let src,isJpeg=false;
      if(f===N('DCTDecode')){if(sc>=1)continue;isJpeg=true;src=await createImageBitmap(new Blob([o.contents],{type:'image/jpeg'}))}
      else if(f===N('FlateDecode')){const dp=look(d.get(N('DecodeParms')));const pred=dp?num(dp.get(N('Predictor')))||1:1;if(pred>1&&pred<10)continue;
        if(dp&&dp.get(N('Colors'))&&num(dp.get(N('Colors')))!==comps)continue;
        const raw=unPredict(await inflate(o.contents),w,comps,pred);if(raw.length<w*h*comps)continue;
        const id=new ImageData(w,h),px=id.data;for(let i=0,j=0;i<w*h;i++,j+=comps){const r=raw[j];px[i*4]=r;px[i*4+1]=comps===3?raw[j+1]:r;px[i*4+2]=comps===3?raw[j+2]:r;px[i*4+3]=255}
        src=await createImageBitmap(id)}
      else continue;
      const c=canvasOf(nw,nh),g=c.getContext('2d');g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(src,0,0,nw,nh);src.close&&src.close();
      let bytes=null,filter='DCTDecode',outCs=N('DeviceRGB');
      const jpg=new Uint8Array(await (await toBlob(c,'image/jpeg',isJpeg?0.88:0.9)).arrayBuffer());
      if(isJpeg||jpg.length<o.contents.length*0.5)bytes=jpg;
      else if(sc<1){const p=g.getImageData(0,0,nw,nh).data,rgb=new Uint8Array(nw*nh*comps);for(let i=0,j=0;i<nw*nh;i++){rgb[j++]=p[i*4];if(comps===3){rgb[j++]=p[i*4+1];rgb[j++]=p[i*4+2]}}
        bytes=await deflate(rgb);filter='FlateDecode';outCs=comps===3?N('DeviceRGB'):N('DeviceGray')}
      if(!bytes||bytes.length>=o.contents.length*MIN_GAIN)continue;
      const nd=ctx.obj({Type:'XObject',Subtype:'Image',Width:nw,Height:nh,BitsPerComponent:8});nd.set(N('ColorSpace'),outCs);nd.set(N('Filter'),N(filter));
      for(const k of ['SMask','Interpolate','Intent','Mask'])if(d.get(N(k)))nd.set(N(k),d.get(N(k)));
      ctx.assign(ref,PDFRawStream.of(nd,bytes));changed++;
    }catch(e){/* imagem que não deu para ler: fica como está */}
  }
  if(!changed)return null;
  const out=await doc.save({useObjectStreams:true});
  return out.length<file.size*MIN_GAIN?new File([out],file.name,{type:'application/pdf',lastModified:Date.now()}):null}
async function shrinkImage(file){
  const bmp=await createImageBitmap(file),max=3508,sc=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const isPng=/png/i.test(file.type);if(sc>=1&&isPng){bmp.close();return null}
  const c=canvasOf(Math.round(bmp.width*sc),Math.round(bmp.height*sc)),g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(bmp,0,0,c.width,c.height);bmp.close();
  const b=await toBlob(c,isPng?'image/png':'image/jpeg',0.9);
  return b&&b.size<file.size*MIN_GAIN?new File([b],file.name,{type:b.type,lastModified:Date.now()}):null}
/* devolve o arquivo menor, ou o próprio arquivo se não compensar */
window.shrinkFile=async function(file,onStep){
  try{
    if((file.type==='application/pdf'||/\.pdf$/i.test(file.name))&&file.size>2*1024*1024)return (await shrinkPdf(file,onStep))||file;
    if(/^image\/(jpeg|png)$/.test(file.type)&&file.size>2*1024*1024)return (await shrinkImage(file))||file;
  }catch(e){console.warn('shrink',e)}
  return file};
})();
