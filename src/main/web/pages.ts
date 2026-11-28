import { CUEDECK_ICON_URI } from '@shared/brand'
import { ANIMATION_KEYFRAMES_CSS } from '../../shared/animation'
import { MOTION_CSS, MOTION_LOOPS, motionLayers } from '../../shared/motionLoops'
import { parseRich } from '../../shared/richText'
import { startChromaKey } from '../../shared/chromaKey'
import { TEXT_MOTION_CSS } from '../../shared/textMotion'
import { fullDesign, remoteDesignCss, type RemoteDesign } from '../../shared/remoteDesign'

/** Built-in motion loops as style strings, applied through the CSSOM (inline style attributes are blocked by the page's policy). */
const MOTION_JSON = JSON.stringify(Object.fromEntries(MOTION_LOOPS.map((m) => [m.id, motionLayers(m.id)])))

// Two small pages served by the built-in web server. They use no libraries and make no outside requests.
// All text from songs, messages or names is inserted with textContent, never as HTML.

const HEAD = (title: string, nonce: string, css: string): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${title}</title>
<link rel="icon" type="image/svg+xml" href="${CUEDECK_ICON_URI}">
<style nonce="${nonce}">${css}</style></head>`

// ---------------------------------------------------------------- Output (OBS / vMix browser source, and the streaming renderer)

const OUTPUT_CSS = `
html,body{margin:0;height:100%;overflow:hidden;background:#000;color:#fff;font-family:"Segoe UI",system-ui,sans-serif}
body.transparent{background:transparent}
#stage{position:absolute;inset:0;overflow:hidden}
.layer{position:absolute;inset:0;overflow:hidden}
.layer>.media{position:absolute;inset:0;width:100%;height:100%}
.dim{position:absolute;inset:0}
.text{position:absolute;inset:0;display:flex;box-sizing:border-box}
.box{position:absolute;display:flex;justify-content:center}
.t{white-space:pre-wrap;overflow-wrap:anywhere;width:100%}
#slides{position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden}
#cam{position:absolute;display:none;overflow:hidden;background:#000}
#cam.round{border-radius:1.2vw;box-shadow:0 .6vw 2vw rgba(0,0,0,.55)}
#fg{position:absolute;inset:0;pointer-events:none}
#black{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity 120ms linear}
#msgs{position:absolute;inset:0;pointer-events:none}
#props{position:absolute;inset:0;pointer-events:none}
.prop{position:absolute;display:flex;align-items:center;justify-content:center;box-sizing:border-box}
.prop .pt{font-weight:700;text-align:center;white-space:pre-wrap;text-shadow:0 3px 10px rgba(0,0,0,.7)}
.lt{display:flex;background:rgba(8,12,22,.86);border-radius:.18em;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.45);animation:lt-in .5s cubic-bezier(.2,.8,.2,1) both}
@keyframes lt-in{from{transform:translateX(-6%);opacity:0}to{transform:none;opacity:1}}
.sb{display:flex;align-items:stretch;background:rgba(8,12,22,.88);border-radius:.2em;padding:.2em .15em;box-shadow:0 8px 30px rgba(0,0,0,.45)}
.sb .tm{display:flex;align-items:center;gap:.35em;padding:0 .4em}
.sb .mid{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 .45em;border-left:1px solid rgba(255,255,255,.15);border-right:1px solid rgba(255,255,255,.15)}
.msg{position:absolute;left:0;right:0;text-align:center;padding:.4em 1em;font-weight:600;overflow:hidden;white-space:nowrap}
.msg.lower{bottom:4%}.msg.top{top:4%}.msg.center{top:50%;transform:translateY(-50%)}
.msg span.tick{display:inline-block;animation:ticker 14s linear infinite}
@keyframes ticker{from{transform:translateX(60%)}to{transform:translateX(-100%)}}
#cap{position:absolute;left:0;right:0;display:flex;justify-content:center;padding:0 6%;box-sizing:border-box;opacity:0;transition:opacity 250ms ease}
#cap.on{opacity:1}
#cap .line{max-width:100%;text-align:center;font-weight:700;white-space:pre-wrap;overflow-wrap:anywhere;text-shadow:0 2px 8px rgba(0,0,0,.85);line-height:1.2}
#cap.plate .line{background:rgba(0,0,0,.6);border-radius:.3em;padding:.2em .6em;text-shadow:none}
${ANIMATION_KEYFRAMES_CSS}
${TEXT_MOTION_CSS}
${MOTION_CSS}`

const OUTPUT_JS = `
(function(){
var MOTION=${MOTION_JSON};
var parseRich=${parseRich.toString()};
var startChromaKey=${startChromaKey.toString()};
var q=new URLSearchParams(location.search), key=q.get('key')||'';
var mode=q.get('mode')==='lyrics'?'lyrics':'frame';
var transparent=q.get('bg')==='transparent'||mode==='lyrics';
var plate=q.get('plate')==='1', pos=q.get('pos')||'bottom', size=Number(q.get('size'))||100;
if(transparent)document.body.className='transparent';
var fgEl=document.getElementById('fg'), fgVid=null, fgId=null, fgSeek=0;
var slidesEl=document.getElementById('slides'), camEl=document.getElementById('cam'), camVid=null, camStream=null, camKey='', camState='off', camTimer=null, lastO=null, areaSig='', camCanvas=null, camKeyStop=null, camChroma=null;
var stage=document.getElementById('stage'), blackEl=document.getElementById('black'), msgs=document.getElementById('msgs'), propsEl=document.getElementById('props'), cap=document.getElementById('cap'), capLine=cap.querySelector('.line');
var prevTextAnim=null, creditScale=100, altStyle=null, layoutA=null, lastSig='', layer=null, H=function(){return slidesEl.clientHeight||window.innerHeight}, W=function(){return slidesEl.clientWidth||window.innerWidth}, SH=function(){return window.innerHeight};
function mediaUrl(id){return '/media/'+id+'?key='+encodeURIComponent(key)}
function el(tag,css,parent){var e=document.createElement(tag);if(css)e.style.cssText=css;if(parent)parent.appendChild(e);return e}
function fmtStyle(f){var h=H();return 'color:'+f.color+';font-family:"'+String(f.fontFamily).replace(/"/g,'')+'","Segoe UI",system-ui,sans-serif;font-size:'+Math.round(h/13*f.fontScale/100)+'px;line-height:'+f.lineHeight+';font-weight:'+(f.bold?700:400)+';text-align:'+f.align+';text-shadow:'+(f.shadow?'0 3px 10px rgba(0,0,0,.7)':'none')+xStyle(f)}
function xStyle(f){var s='';if(f.italic)s+=';font-style:italic';var d=(f.underline?'underline ':'')+(f.strike?'line-through':'');if(d)s+=';text-decoration:'+d;if(f.letterSpacing)s+=';letter-spacing:'+(f.letterSpacing/100)+'em';var c={upper:'uppercase',lower:'lowercase',title:'capitalize'}[f.caps];if(c)s+=';text-transform:'+c;if(f.weight)s+=';font-weight:'+f.weight;if(f.noWrap)s+=';white-space:pre;overflow-wrap:normal';return s}
function boxBg(f){if(!f.boxColor)return null;var op=f.boxOpacity==null?70:f.boxOpacity;if(op<=0)return null;return 'rgba('+hex(f.boxColor)+','+(op/100)+')'}
function words(t,text,f,rich){
  var bg=boxBg(f),target=t;
  if(bg&&f.boxStyle==='lines'){target=el('span','background:'+bg+';padding:.05em '+((f.boxPad==null?30:f.boxPad)/100)+'em;border-radius:'+((f.boxRadius==null?20:f.boxRadius)/100)+'em;box-decoration-break:clone;-webkit-box-decoration-break:clone',t)}
  else if(bg){t.style.display='inline-block';t.style.maxWidth='100%';t.style.boxSizing='border-box';t.style.background=bg;t.style.padding=((f.boxPad==null?30:f.boxPad)/100)+'em';t.style.borderRadius=((f.boxRadius==null?20:f.boxRadius)/100)+'em'}
  if(rich&&text.indexOf('<')>=0){parseRich(text).forEach(function(r){var c='';if(r.b)c+='font-weight:700;';if(r.i)c+='font-style:italic;';if(r.u||r.s)c+='text-decoration:'+(r.u?'underline ':'')+(r.s?'line-through':'')+';';if(r.color)c+='color:'+r.color+';';if(r.mark)c+='background:'+r.mark+';padding:0 .12em;border-radius:.15em;box-decoration-break:clone;-webkit-box-decoration-break:clone;';var sp=el('span',c,target);sp.textContent=r.text})}
  else target.textContent=text;
}
function va(f){return f.vAlign==='top'?'flex-start':f.vAlign==='bottom'?'flex-end':'center'}
function animCss(a){return (!a||a.type==='none')?'':'el-'+a.type+' '+a.durationMs+'ms cubic-bezier(.2,.7,.2,1) '+a.delayMs+'ms both'}
function build(frame){
  var L=el('div',null,null);L.className='layer';
  if(!transparent){
    L.style.background=frame.background;
    if(frame.media&&frame.media.kind==='motion'){
      var ml=MOTION[frame.media.motion];
      if(ml){var mr=el('div',ml.root,L);ml.layers.forEach(function(c){el('div',c,mr)})}
      if(frame.media.dim>0)el('div','background:rgba(0,0,0,'+(frame.media.dim/100)+')',L).className='dim';
    } else if(frame.media){
      var m=frame.media, fit=m.fit==='contain'?'contain':'cover', node;
      if(m.kind==='video'){node=el('video','object-fit:'+fit,L);node.src=mediaUrl(m.assetId);node.muted=true;node.loop=true;node.autoplay=true;node.playsInline=true;node.setAttribute('muted','')}
      else{node=el('img','object-fit:'+fit,L);node.src=mediaUrl(m.assetId)}
      node.className='media';
      if(m.dim>0)el('div','background:rgba(0,0,0,'+(m.dim/100)+')',L).className='dim';
    }
  }
  var f=frame.format;
  if(frame.elements){
    frame.elements.forEach(function(e){
      var ef=Object.assign({},f,e.format||{});
      var b=el('div','left:'+e.x+'%;top:'+e.y+'%;width:'+e.w+'%;height:'+e.h+'%;align-items:'+va(ef),L);b.className='box';
      var an=animCss(e.animation);if(an)b.style.animation=an;
      if(e.kind==='image'){if(e.assetId){
        var cr=e.crop,im;
        if(cr&&typeof cr.l==='number'){var kw=Math.max(.02,1-cr.l-cr.r),kh=Math.max(.02,1-cr.t-cr.b);b.style.overflow='hidden';
          im=el('img','position:absolute;max-width:none;object-fit:fill;left:'+(-cr.l/kw*100)+'%;top:'+(-cr.t/kh*100)+'%;width:'+(100/kw)+'%;height:'+(100/kh)+'%',b)}
        else im=el('img','width:100%;height:100%;object-fit:'+(e.fit==='contain'?'contain':'cover'),b);
        im.src=mediaUrl(e.assetId)}}
      else{var tw=el('div','width:100%;text-align:'+ef.align,b);var t=el('div',fmtStyle(ef)+(boxBg(ef)&&ef.boxStyle!=='lines'?'':';width:100%'),tw);t.className='t';words(t,e.text,ef,true)}
    });
  } else if(frame.text){
    var ta=layoutA&&layoutA.textArea, px=Math.round(W()*f.margin/100), py=Math.round(H()*f.margin/100);
    var T=ta?el('div','left:'+ta.x+'%;top:'+ta.y+'%;width:'+ta.w+'%;height:'+ta.h+'%;right:auto;bottom:auto;overflow:hidden;align-items:'+va(f)+';justify-content:center;padding:'+Math.round(H()*0.012)+'px',L)
            :el('div','align-items:'+va(f)+';justify-content:center;padding:'+py+'px '+px+'px',L);T.className='text';
    var wrap=el('div','width:100%',T);
    var tt=el('div',fmtStyle(f),wrap);tt.className='t';words(tt,frame.text,f,false);
    if(frame.alt){var al=altStyle||{scale:70,color:'#ffe08a',italic:true};var ta=el('div',fmtStyle(f)+';font-size:'+Math.round(H()/13*f.fontScale/100*al.scale/100)+'px;color:'+al.color+';font-style:'+(al.italic?'italic':'normal')+';font-weight:400;margin-top:.4em',wrap);ta.className='t';ta.textContent=frame.alt}
  }
  if(frame.footer&&!transparent){
    var ca=layoutA&&layoutA.creditArea;
    var fo=el('div',(ca?'position:absolute;left:'+ca.x+'%;top:'+ca.y+'%;width:'+ca.w+'%;height:'+ca.h+'%;display:flex;align-items:center;justify-content:center;':'position:absolute;left:4%;right:4%;bottom:2%;')+'text-align:center;opacity:.85;color:'+f.color+';font-family:"'+String(f.fontFamily).replace(/"/g,'')+'","Segoe UI",system-ui,sans-serif;font-size:'+Math.max(10,Math.round(H()/48*(creditScale||100)/100))+'px;text-shadow:0 1px 4px rgba(0,0,0,.75);white-space:nowrap;overflow:hidden;text-overflow:ellipsis',L);
    fo.textContent=frame.footer;
  }
  return L;
}
function syncMedia(m){
  // The full-screen video the operator plays from the media bar. Muted: browser sources carry no sound.
  if(transparent||!m){
    if(fgVid){fgVid.pause();fgVid.removeAttribute('src');fgVid.load();fgEl.textContent='';fgVid=null;fgId=null}
    return;
  }
  if(!fgVid||fgId!==m.assetId){
    fgEl.textContent='';
    fgVid=el('video','position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000',fgEl);
    fgVid.muted=true;fgVid.playsInline=true;fgId=m.assetId;fgSeek=m.seekToken;
    fgVid.src=mediaUrl(m.assetId);
    var v=fgVid,start=m.positionMs/1000;
    v.addEventListener('loadedmetadata',function(){try{v.currentTime=start}catch(e){}},{once:true});
  } else if(m.seekToken!==fgSeek){fgSeek=m.seekToken;fgVid.currentTime=m.positionMs/1000}
  fgVid.loop=m.loop;
  if(m.playing){
    if(fgVid.readyState>0&&Math.abs(fgVid.currentTime-m.positionMs/1000)>1.5)fgVid.currentTime=m.positionMs/1000;
    var p=fgVid.play();if(p&&p.catch)p.catch(function(){});
  } else fgVid.pause();
}
function setCaption(words,withPlate,where,scale){
  cap.style.fontSize=Math.round(SH()/16*scale/100)+'px';
  cap.className=(withPlate?'plate ':'')+(words?'on':'');
  cap.style.top=where==='top'?'6%':where==='center'?'50%':'auto';
  cap.style.bottom=where==='bottom'?'6%':'auto';
  cap.style.transform=where==='center'?'translateY(-50%)':'none';
  if(words)capLine.textContent=words; // keep the last words on screen while fading out
}
function stopCam(){
  if(camStream){camStream.getTracks().forEach(function(t){t.onended=null;t.stop()});camStream=null}
  if(camVid)camVid.srcObject=null;
  setKeying(false);
  camKey='';camState='off';
}
function retryCam(){
  if(camTimer)return;
  camTimer=setTimeout(function(){camTimer=null;camKey='';if(lastO)render(lastO)},5000);
}
function openCam(c){
  // The camera is opened only while a scene needs it, so its light is off the rest of the time.
  var key=[c.deviceId,c.width,c.height,c.fps].join('|');
  if(key===camKey)return;
  stopCam();camKey=key;
  if(!window.isSecureContext||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){camState='unavailable';return}
  camState='opening';
  var dev=c.deviceId?{deviceId:{exact:c.deviceId}}:{};
  var full={width:{ideal:c.width},height:{ideal:c.height},frameRate:{ideal:c.fps}};for(var k in dev)full[k]=dev[k];
  var mine=key;
  navigator.mediaDevices.getUserMedia({video:full,audio:false})
   .catch(function(e){if(e&&e.name==='OverconstrainedError')return navigator.mediaDevices.getUserMedia({video:dev,audio:false});throw e})
   .then(function(s){
     if(camKey!==mine){s.getTracks().forEach(function(t){t.stop()});return}
     camStream=s;
     if(!camVid){camVid=document.createElement('video');camVid.muted=true;camVid.autoplay=true;camVid.playsInline=true;camVid.style.cssText='width:100%;height:100%;display:block';camEl.appendChild(camVid)}
     camVid.srcObject=s;var p=camVid.play();if(p&&p.catch)p.catch(function(){});
     s.getVideoTracks()[0].onended=function(){stopCam();camState='lost';retryCam();if(lastO)render(lastO)};
     camState='ok';if(lastO)render(lastO);
   })
   .catch(function(){if(camKey===mine){camState='failed';camKey='';retryCam()}});
}
// Green screen: the camera is drawn through the keyer onto a canvas, and the video itself is hidden.
function setKeying(on){
  if(on&&camVid&&!camKeyStop){
    if(!camCanvas){camCanvas=document.createElement('canvas');camCanvas.style.cssText='width:100%;height:100%;display:block';camEl.appendChild(camCanvas)}
    camKeyStop=startChromaKey(camVid,camCanvas,function(){return camChroma});
    if(!camKeyStop){camCanvas.style.display='none';return}
  }
  if(!on&&camKeyStop){camKeyStop();camKeyStop=null}
  var keyed=!!camKeyStop;
  if(camCanvas)camCanvas.style.display=keyed?'block':'none';
  if(camVid)camVid.style.visibility=keyed?'hidden':'visible';
  if(camVid)camVid.style.position=keyed?'absolute':'static';
}
function applyCamera(o){
  // If the camera is missing or has failed, the slides simply fill the screen again: the stream never shows a black hole.
  var c=(mode==='frame'&&!transparent)?o.camera:null;
  if(c)openCam(c);else if(camStream||camState!=='off')stopCam();
  var r=(c&&camState==='ok')?c.rects:null;
  var sr=r?r.slides:{x:0,y:0,w:100,h:100};
  var z=(mode==='frame'&&o.zoom&&o.zoom.scale>1)?o.zoom:null; // live zoom magnifies only the slides, not the messages or the camera
  slidesEl.style.cssText='position:absolute;overflow:hidden;left:'+sr.x+'%;top:'+sr.y+'%;width:'+sr.w+'%;height:'+sr.h+'%;visibility:'+((!r||r.slidesVisible)?'visible':'hidden')+(z?';transform:scale('+z.scale+');transform-origin:'+z.x+'% '+z.y+'%':'')+';transition:transform 150ms ease-out';
  if(r&&r.camera){
    var cr=r.camera;
    camChroma=c.chroma||null;
    setKeying(!!camChroma);
    camEl.style.cssText='position:absolute;display:block;overflow:hidden;background:'+(camChroma?'transparent':'#000')+';left:'+cr.x+'%;top:'+cr.y+'%;width:'+cr.w+'%;height:'+cr.h+'%';
    camEl.className=r.rounded?'round':'';
    if(camVid){camVid.style.objectFit=r.fit;camVid.style.transform=c.mirror?'scaleX(-1)':'none'}
    if(camCanvas){camCanvas.style.objectFit=r.fit;camCanvas.style.transform=c.mirror?'scaleX(-1)':'none'}
  } else camEl.style.display='none';
  var asig=slidesEl.clientWidth+'x'+slidesEl.clientHeight; // the slides were laid out for another size: draw them again
  if(asig!==areaSig){areaSig=asig;lastSig=''}
  return !!(r&&r.lowerThird);
}
// Fonts the app added for imported presentations, loaded once each (FontFace needs no style tags, which the page's policy forbids).
var fontSig='';
function loadFonts(list){
  var sig=JSON.stringify(list||[]);if(sig===fontSig||!window.FontFace||!document.fonts)return;fontSig=sig;
  (list||[]).forEach(function(f){
    if(!/^[a-z0-9-]{1,80}\.woff2$/.test(f.file))return;
    try{var ff=new FontFace(f.family,'url(/fonts/'+f.file+'?key='+encodeURIComponent(key)+')',{weight:String(f.weight),style:f.style,unicodeRange:f.range||'U+0-10FFFF'});document.fonts.add(ff);ff.load().then(function(){lastSig='';if(lastO)render(lastO)}).catch(function(){})}catch(e){}
  });
}
function render(o){
  lastO=o;
  loadFonts(o.fonts);
  creditScale=o.creditScale||100;altStyle=o.altStyle||null;layoutA=o.layout||null;
  var sig=JSON.stringify([o.frame,o.transition.type,o.transition.ms,o.transition.cut,creditScale,altStyle,layoutA]);
  if(mode==='lyrics'){ setCaption(o.lyrics||'',plate,pos,size); return; }
  syncMedia(o.media);
  var lower=applyCamera(o);
  setCaption(lower?(o.lyrics||''):'',true,'bottom',100);
  if(sig!==lastSig){
    lastSig=sig;
    var next=build(o.frame), old=layer, tr=o.transition, ta=o.textAnim, pta=prevTextAnim;
    slidesEl.appendChild(next);
    var ms=tr.cut?0:tr.ms;
    var a=ms>0?o.anim:null;
    // The words' own IN / OUT effects (whole text): the new words arrive with theirs, the old ones leave with theirs.
    if(ta&&ta.in)next.querySelectorAll('.t').forEach(function(t){t.style.animation=ta.in});
    var keep=(!tr.cut&&pta&&pta.out)?pta.outMs:0;
    if(old&&keep)old.querySelectorAll('.t').forEach(function(t){t.style.animation=pta.out});
    if(old&&(a||keep)){
      if(a&&a.out)old.style.animation=a.out;
      if(a&&a.in)next.style.animation=a.in;
      setTimeout(function(){if(old.parentNode)old.parentNode.removeChild(old)},Math.max(a?ms:0,keep)+60);
    } else if(old){old.parentNode.removeChild(old)}
    layer=next;prevTextAnim=ta||null;
  }
  blackEl.style.opacity=(o.frame.black&&!transparent)?1:0;
  if(o.frame.black&&transparent&&layer)layer.style.visibility='hidden';else if(layer)layer.style.visibility='visible';
  drawProps(o.frame.black?[]:(o.props||[])); // Black screen covers props here too
  msgs.textContent='';
  o.messages.forEach(function(m){
    var d=el('div','font-size:'+Math.round(SH()/16*m.fontScale/100)+'px;color:'+m.color+';background:rgba('+hex(m.background)+','+(m.opacity/100)+')',msgs);
    d.className='msg '+m.position;
    if(m.scroll){var s=el('span',null,d);s.className='tick';s.textContent=m.text}else d.textContent=m.text;
  });
}
function drawProps(list){
  propsEl.textContent='';
  list.forEach(function(p){
    var b=el('div','left:'+p.x+'%;top:'+p.y+'%;width:'+p.w+'%;height:'+p.h+'%;opacity:'+(p.opacity/100)+';color:'+p.color+';font-size:'+Math.round(SH()/13*p.fontScale/100)+'px',propsEl);b.className='prop';
    if(p.kind==='image'){if(p.assetId){var im=el('img','width:100%;height:100%;object-fit:contain',b);im.src=mediaUrl(p.assetId)}return}
    if(p.kind==='lowerThird'){
      b.style.alignItems='flex-end';b.style.justifyContent='flex-start';
      var lt=el('div',null,b);lt.className='lt';
      el('div','width:.14em;flex:none;background:'+(p.accent||'#3aa6ff'),lt);
      var tx=el('div','padding:.28em .6em',lt);
      var l1=el('div','font-weight:700;line-height:1.15;white-space:pre-wrap',tx);l1.textContent=p.text;
      if(p.text2){var l2=el('div','font-size:.6em;font-weight:500;margin-top:.08em;color:'+(p.accent||'#3aa6ff'),tx);l2.textContent=p.text2}
      return;
    }
    if(p.kind==='scoreboard'){
      var sb=el('div','border-top:.06em solid '+(p.accent||'#facc15'),b);sb.className='sb';
      var teams=p.teams||[],half=Math.ceil(teams.length/2);
      function team(t){var d=el('div',null,sb);d.className='tm';el('span','width:.22em;align-self:stretch;border-radius:3px;background:'+t.color,d);var n=el('span','font-size:.62em;font-weight:700;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap',d);n.textContent=t.name;var s=el('span','font-weight:800;font-variant-numeric:tabular-nums;min-width:1.1em;text-align:center',d);s.textContent=String(t.score)}
      teams.slice(0,half).forEach(team);
      if(p.clock||p.period){var m=el('div',null,sb);m.className='mid';if(p.clock){var c=el('span','font-size:.7em;font-weight:700;font-variant-numeric:tabular-nums',m);c.textContent=p.clock}if(p.period){var pr=el('span','font-size:.42em;font-weight:600;opacity:.8;text-transform:uppercase',m);pr.textContent=p.period}}
      teams.slice(half).forEach(team);
      return;
    }
    var t=el('div',null,b);t.className='pt';t.textContent=p.text;
  });
}
function hex(c){var m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c||'');return m?parseInt(m[1],16)+','+parseInt(m[2],16)+','+parseInt(m[3],16):'0,0,0'}
function connect(){
  var es=new EventSource('/api/output/events?key='+encodeURIComponent(key));
  es.onmessage=function(ev){try{render(JSON.parse(ev.data))}catch(e){}};
  es.onerror=function(){es.close();setTimeout(connect,2000)};
}
connect();
})();`

export function outputPage(nonce: string): string {
  return `${HEAD('CueDeck output', nonce, OUTPUT_CSS)}<body>
<div id="stage"><div id="slides"></div><div id="cam"></div></div><div id="fg"></div><div id="props"></div><div id="msgs"></div>
<div id="cap"><div class="line"></div></div><div id="black"></div>
<script nonce="${nonce}">${OUTPUT_JS}</script></body></html>`
}


// ---------------------------------------------------------------- Stage display (tablets for the band and speaker)

const STAGE_CSS = `
html,body{margin:0;height:100%;overflow:hidden;background:#000;color:#fff;font-family:"Segoe UI",system-ui,sans-serif}
#root{position:absolute;inset:0}
.box{position:absolute;box-sizing:border-box;overflow:hidden}
.fit{width:100%;height:100%;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.15;display:flex;align-items:center}
.fit>span{width:100%}
.cap{flex:none;font-weight:700;letter-spacing:1px}
.col{display:flex;flex-direction:column;width:100%;height:100%}
.col>.body{flex:1;min-height:0}
.ticker{display:inline-block;white-space:nowrap;font-weight:700;animation:ticker 14s linear infinite}
@keyframes ticker{from{transform:translateX(100%)}to{transform:translateX(-100%)}}
#idle{position:absolute;left:0;right:0;bottom:2%;text-align:center;color:#5c6680;display:none}
#hint{position:absolute;right:8px;top:6px;font-size:12px;color:#5c6680;opacity:.7}
.framed{border:2px solid;border-radius:10px;padding:1.2% 2% 2.2%}
.fcap{position:absolute;left:50%;bottom:0;transform:translate(-50%,55%);padding:0 .7em;font-weight:800;letter-spacing:.12em;white-space:nowrap;line-height:1}
#cm{position:absolute;right:8px;bottom:8px;z-index:5;font-size:14px;padding:8px 12px;border-radius:8px;border:1px solid #394150;background:#161b26;color:#e6e9f0}`

const STAGE_JS = `
(function(){
var key=new URLSearchParams(location.search).get('key')||'';
var root=document.getElementById('root'), idle=document.getElementById('idle'), last='', current=null;
function mk(tag,css,parent){var e=document.createElement(tag);if(css)e.style.cssText=css;if(parent)parent.appendChild(e);return e}
function justify(a){return a==='left'?'flex-start':a==='right'?'flex-end':'center'}
function fit(box,px){
  var size=Math.max(10,Math.round(px));box.style.fontSize=size+'px';
  for(var i=0;i<40&&size>10&&(box.scrollHeight>box.clientHeight+1||box.scrollWidth>box.clientWidth+1);i++){size=Math.max(10,Math.floor(size*0.93));box.style.fontSize=size+'px'}
}
function draw(p){
  var H=window.innerHeight, base=H/13, fits=[];
  document.body.style.background=p.background;
  root.textContent='';
  p.items.forEach(function(it){
    if(!it.text&&!it.caption&&!it.frame)return;
    var box=mk('div','left:'+it.x+'%;top:'+it.y+'%;width:'+it.w+'%;height:'+it.h+'%'+(it.fill?';background:'+it.fill+';padding:0 2%':''),root);box.className='box';
    var size=base*it.sizePct/100, host=box;
    if(it.frame){
      // The outline and its caption sit outside the clipped box, so the caption can cut into the line.
      box.style.overflow='visible';var fr=mk('div','position:absolute;inset:0;border-color:'+it.frame.color,box);fr.className='framed';
      var fc=mk('div','color:'+it.frame.color+';background:'+p.background+';font-size:'+Math.max(9,Math.round(base*0.32))+'px',box);fc.className='fcap';fc.textContent=it.frame.caption;
      host=mk('div','position:absolute;inset:0;overflow:hidden;padding:2% 3% 4%;box-sizing:border-box;display:flex',box);
      if(!it.text&&!it.caption)return;
    }
    if(it.caption){
      host=mk('div',null,box);host.className='col';
      var c=mk('div','font-size:'+Math.max(10,size*0.45)+'px;color:#7f8aa3',host);c.className='cap';c.textContent=it.caption;
      var body=mk('div',null,host);body.className='body';host=body;
    }
    if(it.scroll){
      var t=mk('div','width:100%;height:100%;display:flex;align-items:center;overflow:hidden',host);
      var s=mk('span','font-size:'+size+'px;color:'+it.color,t);s.className='ticker';s.textContent=it.text;return;
    }
    var f=mk('div','color:'+it.color+';font-weight:'+(it.bold?700:400)+';text-align:'+it.align+';justify-content:'+justify(it.align)+(it.mono?';font-family:ui-monospace,Menlo,Consolas,\"Courier New\",monospace;white-space:pre;overflow-wrap:normal':''),host);f.className='fit';
    var sp=mk('span',null,f);sp.textContent=(it.mono&&it.alt&&modeOf(it)==='numbers')?it.alt:it.text;fits.push([f,size]);
    if(it.zoom&&it.zoom.scale>1){f.style.transform='scale('+it.zoom.scale+')';f.style.transformOrigin=it.zoom.x+'% '+it.zoom.y+'%'}
  });
  fits.forEach(function(x){fit(x[0],x[1])});
  syncCm(p);
  idle.style.display=p.hasLive?'none':'block';idle.style.fontSize=(base*0.5)+'px';
}
var chordPick=null;try{var cp=localStorage.getItem('chordMode');chordPick=(cp==='numbers'||cp==='letters')?cp:null}catch(e){}
function modeOf(it){return chordPick||it.pref||'letters'} // this tablet's own choice wins, else what the song asks for
function setChordMode(m){chordPick=m;try{localStorage.setItem('chordMode',m)}catch(e){}if(current)draw(current)}
window.setChordMode=setChordMode;
var cmBtn=document.getElementById('cm');
function firstChords(p){for(var i=0;i<p.items.length;i++){if(p.items[i].mono&&p.items[i].alt)return p.items[i]}return null}
cmBtn.addEventListener('click',function(ev){ev.stopPropagation();var f=current&&firstChords(current);setChordMode(f&&modeOf(f)==='numbers'?'letters':'numbers')});
function syncCm(p){var f=firstChords(p);cmBtn.hidden=!f;cmBtn.textContent='Chords: '+(f&&modeOf(f)==='numbers'?'Numbers':'Letters')}
function render(p){var j=JSON.stringify(p);if(j===last)return;last=j;current=p;draw(p)}
window.addEventListener('resize',function(){if(current)draw(current)});
document.addEventListener('click',function(){var d=document.documentElement;if(!document.fullscreenElement&&d.requestFullscreen)d.requestFullscreen().catch(function(){});document.getElementById('hint').style.display='none'});
function connect(){
  var es=new EventSource('/api/stage/events?key='+encodeURIComponent(key));
  es.onmessage=function(ev){try{render(JSON.parse(ev.data))}catch(e){}};
  es.onerror=function(){es.close();setTimeout(connect,2000)};
}
connect();
})();`

export function stagePage(nonce: string): string {
  return `${HEAD('CueDeck stage display', nonce, STAGE_CSS)}<body>
<div id="root"></div><div id="idle">Nothing is live yet</div><div id="hint">Tap for full screen</div><button id="cm" hidden>Chords: Letters</button>
<script nonce="${nonce}">${STAGE_JS}</script></body></html>`
}

// ---------------------------------------------------------------- Remote (phone / tablet)

const REMOTE_CSS = `
*{box-sizing:border-box}html,body{margin:0;background:#0f1419;color:#e8edf2;font-family:system-ui,"Segoe UI",sans-serif;-webkit-tap-highlight-color:transparent}
body{padding:env(safe-area-inset-top) 12px calc(24px + env(safe-area-inset-bottom))}
h1{font-size:15px;margin:14px 0 8px;color:#9fb0c0;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
button{font:inherit;color:inherit;border:0;border-radius:12px;background:#243040;padding:14px 10px;min-height:52px;touch-action:manipulation}
button:active{filter:brightness(1.4)}button.on{background:#2f6f4f}button.warn{background:#7a2b2b}button.go{background:#2a5db0;font-size:20px;font-weight:700}
.gap{margin-top:8px}#sermonpage{opacity:.7;margin:-4px 0 6px}#sermontext{white-space:pre-wrap;font-size:20px;line-height:1.45;padding:12px;border-radius:12px;background:rgba(127,127,127,.12);max-height:55vh;overflow:auto}.hold{touch-action:none;user-select:none;-webkit-user-select:none}
.row{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(110px,1fr))}.row.two{grid-template-columns:1fr 1fr}.row.three{grid-template-columns:1fr 1fr 1fr}.row.four{grid-template-columns:1fr 1fr 1fr 1fr}
.card{background:#171e27;border-radius:14px;padding:12px}.now{white-space:pre-wrap;font-size:19px;line-height:1.3;min-height:3.9em}
.muted{color:#8798a8;font-size:13px}.next{white-space:pre-wrap;font-size:14px;color:#9fb0c0;margin-top:8px;border-top:1px solid #243040;padding-top:8px}
.tag{display:inline-block;font-size:12px;padding:2px 8px;border-radius:99px;background:#243040;margin-right:6px}.tag.red{background:#7a2b2b}.tag.green{background:#2f6f4f}
input{font:inherit;font-size:28px;letter-spacing:.3em;text-align:center;width:100%;padding:14px;border-radius:12px;border:2px solid #243040;background:#171e27;color:inherit}
#login{max-width:340px;margin:18vh auto 0;text-align:center}#err{color:#ff8a8a;min-height:1.4em;margin:8px 0}
input[type=range]{padding:0;letter-spacing:0;border:0;height:34px}
button.full{width:100%}button.big{min-height:76px;font-size:22px}.tight{margin-top:10px}.statusrow{margin-top:12px}
#flash{position:fixed;left:12px;right:12px;top:8px;z-index:5;background:#7a2b2b}
#signout{text-align:center;margin-top:24px}#signout button{min-height:40px;padding:6px 14px}
input.txt{font-size:16px;letter-spacing:0;text-align:left;padding:12px;margin-bottom:8px;border-width:1px}
#csend{font-size:17px}.hint{margin-top:8px}#chatlog{max-height:34vh;overflow:auto;margin-bottom:8px}.cm{margin:0 0 8px;font-size:15px;line-height:1.3;word-break:break-word}.cm b{color:#9fb0c0;font-size:12px;display:block}.cm.op{color:#8fc1ff}
[hidden]{display:none !important}`

const REMOTE_JS = `
(function(){
var tok=sessionStorage.getItem('shepherd-token')||'', timer=null, state=null, busy=false, outRev=-1, outline=[], slideSig='', lastActive=null, chatId=0, chatEpoch=null, chatFirst=true;
var $=function(id){return document.getElementById(id)};
function mk(tag,cls,text,parent){var e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;if(parent)parent.appendChild(e);return e}
function api(path,body){
  if(PREVIEW){
    if(path==='/api/state')return Promise.resolve(PREVIEW.state);
    if(path==='/api/outline')return Promise.resolve(PREVIEW.outline);
    if(path.indexOf('/api/chat')===0)return Promise.resolve(body?{ok:true}:{messages:[{id:1,from:'operator',name:'Operator',text:'Welcome! This is how chat looks.'}],lastId:1,epoch:1});
    flash('Preview: the buttons do nothing here.');return Promise.resolve({ok:true});
  }
  var o={method:body?'POST':'GET',headers:{'Authorization':'Bearer '+tok}};
  if(body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(body)}
  return fetch(path,o).then(function(r){if(r.status===401){logout();throw new Error('auth')}return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Failed');return j})});
}
function logout(){tok='';sessionStorage.removeItem('shepherd-token');clearInterval(timer);$('app').hidden=true;$('login').hidden=false}
function login(){
  if(PREVIEW){start();return}
  var pin=$('pin').value.trim();$('err').textContent='';
  fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:pin})})
   .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Could not sign in');return j})})
   .then(function(j){tok=j.token;sessionStorage.setItem('shepherd-token',tok);$('pin').value='';start()})
   .catch(function(e){$('err').textContent=e.message});
}
function send(cmd){
  if(busy)return;busy=true;
  api('/api/command',cmd).then(refresh).catch(function(e){if(e.message!=='auth')flash(e.message)}).then(function(){busy=false});
}
// PTZ: hold a button to move or zoom, let go to stop. The pad is built once (a rebuilt button would never hear the finger lift),
// commands skip the one-at-a-time queue so "stop" is never dropped, and lifting a finger anywhere stops the camera.
var ptzHeld=null,ptzSig='';
function ptzSend(c){api('/api/command',{type:'ptz',cmd:c}).catch(function(e){if(e.message!=='auth')flash(e.message)})}
function ptzStop(){if(!ptzHeld)return;var h=ptzHeld;ptzHeld=null;ptzSend(h==='zoom'?{op:'zoom',dir:'stop'}:{op:'move',dir:'stop'})}
document.addEventListener('pointerup',ptzStop);
document.addEventListener('DOMContentLoaded',function(){
  var p=$('sermonprev'),n=$('sermonnext');
  if(p)p.onclick=function(){send({type:'sermon',op:'previous'})};
  if(n)n.onclick=function(){send({type:'sermon',op:'next'})};
});document.addEventListener('pointercancel',ptzStop);
window.addEventListener('blur',ptzStop);document.addEventListener('visibilitychange',function(){if(document.hidden)ptzStop()});
function ptzHold(label,cmd,parent){
  var b=mk('button','',label,parent);
  b.onpointerdown=function(e){e.preventDefault();ptzStop();ptzHeld=cmd.op;ptzSend(cmd)};
  b.oncontextmenu=function(e){e.preventDefault()};
  return b;
}
function buildPtz(c){
  var box=$('ptz');box.hidden=!c.ptz;if(!c.ptz)return;
  var pad=$('ptzpad');
  if(!pad.firstChild){
    [['↖','upleft'],['↑','up'],['↗','upright'],['←','left'],['⌂','home'],['→','right'],['↙','downleft'],['↓','down'],['↘','downright']].forEach(function(d){
      if(d[1]==='home'){btn(d[0],'',function(){ptzSend({op:'home'})},pad);return}
      ptzHold(d[0],{op:'move',dir:d[1]},pad);
    });
    var z=$('ptzzoom');ptzHold('Zoom −',{op:'zoom',dir:'out'},z);ptzHold('Zoom +',{op:'zoom',dir:'in'},z);
  }
  var sig=JSON.stringify(c.presets);if(sig===ptzSig)return;ptzSig=sig;
  var pr=$('ptzpre');pr.textContent='';
  c.presets.forEach(function(p){btn(p.name,'',function(){ptzSend({op:'preset',action:'recall',slot:p.slot})},pr)});
}
function flash(m){var f=$('flash');f.textContent=m;f.hidden=false;setTimeout(function(){f.hidden=true},3500)}
function btn(label,cls,fn,parent){var b=mk('button',cls,label,parent);b.onclick=fn;return b}
function fmt(ms){var s=Math.floor(ms/1000);return Math.floor(s/60)+':'+('0'+(s%60)).slice(-2)}
function draw(s){
  var L=s.live;
  $('status').textContent='';
  if(L.black)mk('span','tag red','Black',$('status'));if(L.frozen)mk('span','tag','Frozen',$('status'));if(L.textCleared)mk('span','tag','Text cleared',$('status'));
  if(s.stream.state!=='idle')mk('span','tag '+(s.stream.state==='live'?'green':s.stream.state==='error'?'red':''),'Stream: '+s.stream.state,$('status'));
  $('title').textContent=L.hasLive?(L.title+(L.section?' · '+L.section:'')+(L.position?'  ('+L.position+')':'')):'Nothing live';
  $('now').textContent=L.current||'';
  $('nextTxt').textContent=L.next?('Next: '+L.next):(L.nextItem?('Next item: '+L.nextItem):'');
  $('nextTxt').hidden=!($('nextTxt').textContent);
  var c=$('ctl');c.textContent='';
  btn(L.black?'Black: ON':'Black','warn'+(L.black?' on':''),function(){send({type:'black',state:'toggle'})},c);
  btn('Clear text','',function(){send({type:'clear',what:'text'})},c);
  btn('Clear all','',function(){send({type:'clear',what:'all'})},c);
  var cb=$('camera');cb.parentNode.hidden=!s.camera.configured;cb.textContent='';
  [['off','Slides'],['full','Camera'],['pip','Corner'],['split','Side by side'],['lower','Words on camera']].forEach(function(p){btn(p[1],s.camera.stream===p[0]?'on':'',function(){send({type:'camera',target:'stream',layout:p[0]})},cb)});
  var sm=$('sermon');sm.hidden=!s.sermon.on;
  if(s.sermon.on){$('sermonpage').textContent=s.sermon.page;$('sermontext').textContent=s.sermon.text}
  var cs=$('camsrc');cs.hidden=s.camera.sources.length<2;cs.textContent='';
  s.camera.sources.forEach(function(c){btn(c.name,s.camera.active===c.id?'on':'',function(){send({type:'cameraSource',id:c.id})},cs)});
  buildPtz(s.camera);
  section('macros','Macros',s.macros,function(m,p){var b=btn(m.name,'',function(){send({type:'macro',id:m.id})},p);b.style.borderLeft='6px solid '+m.color});
  section('timers','Timers',s.timers,function(t,p){btn((t.running?'Pause ':'Start ')+t.name,t.running?'on':'',function(){send({type:'timer',op:t.running?'pause':'start',id:t.id})},p)});
  section('messages','Messages',s.messages,function(m,p){btn(m.name,m.showing?'on':'',function(){send({type:'message',op:m.showing?'hide':'show',id:m.id})},p)});
  section('props','Props',s.props,function(m,p){btn(m.name,m.showing?'on':'',function(){send({type:'prop',op:'toggle',id:m.id})},p)});
  $('quickBox').hidden=!(s.quick&&s.quick.allowed);
  var zm=s.zoom||{scale:1,x:50,y:50}, zoomed=zm.scale>1;
  $('zoomBox').hidden=!s.live.hasLive;
  $('zoomLabel').textContent=zoomed?'Zoomed in to '+Math.round(zm.scale*100)+'%. Use the arrows to move the view.':'Showing the whole slide.';
  $('zPad').hidden=!zoomed;$('zReset').disabled=!zoomed;$('zOut').disabled=!zoomed;$('zIn').disabled=zm.scale>=4;
  var a=s.audio, ac=$('audio');ac.textContent='';
  mk('div','muted',a.track?(a.track+(a.playlist?' — '+a.playlist:'')+'  '+fmt(a.positionMs)+' / '+fmt(a.durationMs)):'No audio playing',ac);
  if(a.error)mk('div','muted',a.error,ac);
  var r=mk('div','row three',undefined,ac);
  btn('⏮','',function(){send({type:'audio',request:{type:'previous'}})},r);
  btn(a.status==='playing'?'⏸':'▶','',function(){send({type:'audio',request:{type:a.status==='playing'?'pause':'resume'}})},r);
  btn('⏭','',function(){send({type:'audio',request:{type:'next'}})},r);
  var r2=mk('div','row two',undefined,ac);r2.style.marginTop='8px';
  btn('Fade out','',function(){send({type:'audio',request:{type:'fadeOut'}})},r2);
  btn('Stop','',function(){send({type:'audio',request:{type:'stop'}})},r2);
  var v=mk('input',undefined,undefined,ac);v.type='range';v.min=0;v.max=100;v.value=Math.round(a.volume*100);
  v.onchange=function(){send({type:'audio',request:{type:'volume',value:Number(v.value)/100}})};
  var sc=$('stream');sc.textContent='';sc.parentNode.hidden=!s.stream.allowed;
  if(s.stream.allowed){
    var live=s.stream.state==='live'||s.stream.state==='starting'||s.stream.state==='reconnecting';
    btn(live?'Stop streaming':'Start streaming',live?'warn':'go',function(){if(!live||confirm('Stop the live stream?'))send({type:'stream',op:live?'stop':'start'})},sc).style.width='100%';
    if(s.stream.message)mk('div','muted',s.stream.message,sc);
    var rec=s.record.state==='recording'||s.record.state==='starting';
    var rb=btn(rec?'Stop recording':'Start recording',rec?'warn':'',function(){if(!rec||confirm('Stop recording?'))send({type:'record',op:rec?'stop':'start'})},sc);rb.style.marginTop='8px';rb.style.width='100%';
    if(s.record.message)mk('div','muted',s.record.message,sc);
  }
}
function drawSlides(active){
  var sig=outRev+'|'+active;
  if(sig===slideSig)return;slideSig=sig;
  var box=$('slides');box.parentNode.hidden=outline.length===0;box.textContent='';
  var group=null, activeEl=null;
  outline.forEach(function(sl){
    if(sl.group!==group){group=sl.group;if(group)mk('div','muted',group,box).style.cssText='margin:10px 2px 4px;font-weight:600'}
    var b=mk('button',sl.id===active?'on':'',undefined,box);b.style.cssText='display:block;width:100%;text-align:left;margin-bottom:6px;min-height:48px';
    var l=mk('div','muted',sl.label||'Slide',b);l.style.fontSize='12px';
    mk('div',undefined,sl.text||'(empty)',b).style.cssText='white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    b.onclick=function(){send({type:'goto',slideId:sl.id})};
    if(sl.id===active)activeEl=b;
  });
  if(activeEl&&active!==lastActive)activeEl.scrollIntoView({block:'center'});
  lastActive=active;
}
function loadOutline(s){
  if(s.outlineRev!==outRev){
    api('/api/outline').then(function(o){outRev=o.rev;outline=o.slides;slideSig='';drawSlides(s.live.liveSlideId)}).catch(function(){});
  } else drawSlides(s.live.liveSlideId);
}
function section(id,title,items,make){
  var box=$(id);box.parentNode.hidden=items.length===0;box.textContent='';
  items.forEach(function(i){make(i,box)});
}
function addChat(m){var ph=$('chatlog').querySelector('.muted');if(ph)ph.remove();var d=mk('div','cm'+(m.from==='operator'?' op':''),undefined,$('chatlog'));mk('b',undefined,m.name,d);d.appendChild(document.createTextNode(m.text));$('chatlog').scrollTop=$('chatlog').scrollHeight}
function pollChat(){
  api('/api/chat?since='+chatId).then(function(j){
    if(chatEpoch!==null&&(j.epoch!==chatEpoch||j.lastId<chatId)){chatId=0;$('chatlog').textContent='';chatEpoch=j.epoch;return pollChat()}
    chatEpoch=j.epoch;
    j.messages.forEach(function(m){addChat(m);chatId=Math.max(chatId,m.id);if(!chatFirst&&m.from==='operator')flash('Operator: '+m.text)});
    chatFirst=false;
  }).catch(function(){})
}
function sendChat(){
  var t=$('ctext').value.trim();if(!t)return;
  var name=$('cname').value.trim();try{localStorage.setItem('shepherd-name',name)}catch(e){}
  api('/api/chat',{name:name,text:t}).then(function(){$('ctext').value='';pollChat()}).catch(function(e){if(e.message!=='auth')flash(e.message)});
}
function sendQuick(target){
  var t=$('qtext').value.trim();if(!t)return;
  api('/api/quick',{text:t,target:target,seconds:20,position:'lower'}).then(function(){$('qtext').value='';flash('Shown for 20 seconds')}).catch(function(e){if(e.message!=='auth')flash(e.message)});
}
function refresh(){pollChat();return api('/api/state').then(function(s){state=s;draw(s);loadOutline(s)}).catch(function(e){if(e.message!=='auth')$('title').textContent='Connection lost…'})}
function start(){$('login').hidden=true;$('app').hidden=false;refresh();clearInterval(timer);timer=setInterval(refresh,1000)}
$('go').onclick=login;$('pin').onkeydown=function(e){if(e.key==='Enter')login()};
$('prev').onclick=function(){send({type:'previous'})};$('next').onclick=function(){send({type:'next'})};
$('out').onclick=logout;
[['zIn','in'],['zOut','out'],['zReset','reset'],['zL','left'],['zR','right'],['zU','up'],['zD','down']].forEach(function(z){$(z[0]).onclick=function(){send({type:'zoom',step:z[1]})}});
$('csend').onclick=sendChat;$('ctext').onkeydown=function(e){if(e.key==='Enter')sendChat()};
$('qAud').onclick=function(){sendQuick('audience')};$('qStage').onclick=function(){sendQuick('stage')};
try{$('cname').value=localStorage.getItem('shepherd-name')||''}catch(e){}
function applyDesign(){
  var app=$('app'), end=$('signout');
  (DESIGN.sections||[]).forEach(function(x){var el=document.querySelector('[data-sec="'+x.id+'"]');if(!el)return;app.insertBefore(el,end);if(x.show)el.classList.remove('off');else el.classList.add('off')});
}
applyDesign();
if(PREVIEW){if(PREVIEW.screen==='app')start()}else if(tok)start();
})();`

/** JSON that is safe inside a <script> element. */
const scriptJson = (v: unknown): string => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

/**
 * The phone remote. `design` sets its colours, sizes, title and which sections show in which order. `preview` (used only by the
 * designer inside CueDeck) fills it with a snapshot of the real state, and its buttons do nothing.
 */
export function remotePage(nonce: string, churchName: string, design?: RemoteDesign, preview?: RemotePreview): string {
  const d = fullDesign(design)
  const safeName = (d.title || churchName).replace(/[<>&"']/g, '').slice(0, 80) || 'CueDeck'
  return `${HEAD('CueDeck remote', nonce, REMOTE_CSS + remoteDesignCss(d) + '.off{display:none !important}')}<body>
<div id="login"><img src="${CUEDECK_ICON_URI}" width="56" height="56" alt="CueDeck"><h1>${safeName}</h1><p class="muted">Enter the PIN shown in CueDeck → Network.</p>
<input id="pin" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN"><div id="err"></div><button id="go" class="go full">Connect</button></div>
<div id="app" hidden>
<div id="flash" class="card" hidden></div>
<div data-sec="live"><div class="statusrow"><span id="status"></span></div>
<h1 id="title">Connecting…</h1>
<div class="card"><div id="now" class="now"></div><div id="nextTxt" class="next"></div></div></div>
<div data-sec="controls" class="row two tight"><button id="prev" class="big">◀ Back</button><button id="next" class="go big">Next ▶</button></div>
<div data-sec="screen"><h1>Screen</h1><div id="ctl" class="row three"></div></div>
<div id="zoomBox" data-sec="zoom" hidden><h1>Zoom</h1><div class="card"><div id="zoomLabel" class="muted"></div><div class="row three"><button id="zOut">− Out</button><button id="zIn">+ In</button><button id="zReset">Whole slide</button></div><div id="zPad" class="row four" hidden><button id="zL">◀</button><button id="zU">▲</button><button id="zD">▼</button><button id="zR">▶</button></div></div></div>
<div id="sermon" hidden><h1>Sermon notes</h1><div class="sub" id="sermonpage"></div><div id="sermontext" class="notes"></div>
<div class="row two gap"><button id="sermonprev">◀ Previous page</button><button id="sermonnext">Next page ▶</button></div></div>
<div data-sec="camera" hidden><h1>Camera on the stream</h1><div id="camera" class="row"></div><div id="camsrc" class="row gap" hidden></div>
<div id="ptz" hidden><h1>Move the camera</h1><div id="ptzpad" class="row three hold"></div><div id="ptzzoom" class="row two gap hold"></div><div id="ptzpre" class="row gap"></div></div></div>
<div data-sec="slides" hidden><h1>Slides</h1><div id="slides"></div></div>
<div data-sec="macros" hidden><h1>Macros</h1><div id="macros" class="row"></div></div>
<div data-sec="timers" hidden><h1>Timers</h1><div id="timers" class="row"></div></div>
<div data-sec="messages" hidden><h1>Messages</h1><div id="messages" class="row"></div></div>
<div data-sec="props" hidden><h1>Props</h1><div id="props" class="row"></div></div>
<div id="quickBox" data-sec="quick" hidden><h1>Announce on screen</h1><div class="card"><input id="qtext" class="txt" maxlength="200" placeholder="Short announcement" autocomplete="off"><div class="row two"><button id="qAud">To audience</button><button id="qStage">To stage</button></div><div class="muted hint">Shows for 20 seconds, then hides itself.</div></div></div>
<div data-sec="chat"><h1>Chat with the operator</h1><div class="card"><div id="chatlog"><div class="muted">No messages yet.</div></div><input id="cname" class="txt" maxlength="24" placeholder="Your name (optional)" autocomplete="off"><input id="ctext" class="txt" maxlength="300" placeholder="Message to the operator" autocomplete="off"><button id="csend" class="go full">Send</button></div></div>
<div data-sec="audio"><h1>Audio</h1><div class="card" id="audio"></div></div>
<div data-sec="stream" hidden><h1>Stream and recording</h1><div id="stream"></div></div>
<p id="signout"><button id="out">Sign out</button></p>
</div>
<script nonce="${nonce}">var DESIGN=${scriptJson(d)};var PREVIEW=${scriptJson(preview ?? null)};${REMOTE_JS}</script></body></html>`
}

/** What the designer's preview shows: the real current state, the slide list, and which screen (sign-in or the remote). */
export interface RemotePreview { state: unknown; outline: unknown; screen: 'login' | 'app' }
