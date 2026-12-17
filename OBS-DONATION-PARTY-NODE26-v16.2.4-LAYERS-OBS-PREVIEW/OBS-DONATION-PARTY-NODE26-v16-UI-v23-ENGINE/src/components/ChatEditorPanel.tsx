import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { Copy, MessageSquare, Volume2, Move, Maximize2, RotateCcw, Sparkles, Eye, EyeOff, FlaskConical, ExternalLink } from 'lucide-react';

type ChatMessage = { id:string; authorName:string; authorAvatar:string|null; authorChannelId:string|null; text:string; publishedAt:string };
type LayerKey = 'panel' | 'message' | 'author' | 'badge';
type ResizeHandle = 'nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w';
type Rect = {x:number;y:number;width:number;height:number};
type Theme = {id:string;name:string;panel:string;message:string;text:string;accent:string;radius:number;style:string;opacity:number};
const themes:Theme[] = [
 {id:'neon',name:'Neon Glass',panel:'rgba(7,15,31,.72)',message:'rgba(13,20,39,.88)',text:'#f8fafc',accent:'#67e8f9',radius:22,style:'glass',opacity:88},
 {id:'gold',name:'Cinematic Gold',panel:'rgba(20,16,10,.72)',message:'rgba(31,25,16,.95)',text:'#fff4d6',accent:'#e9c46a',radius:10,style:'cinema',opacity:96},
 {id:'royal',name:'Royal Purple',panel:'rgba(49,46,129,.25)',message:'linear-gradient(120deg,#312e81,#701a75)',text:'#fff',accent:'#e9a8ff',radius:24,style:'gradient',opacity:100},
 {id:'minimal',name:'Minimal Light',panel:'transparent',message:'rgba(255,255,255,.96)',text:'#172033',accent:'#2563eb',radius:14,style:'minimal',opacity:98},
 {id:'cyber',name:'Cyber Pulse',panel:'rgba(2,6,23,.35)',message:'rgba(5,10,22,.96)',text:'#e0f2fe',accent:'#22d3ee',radius:4,style:'cyber',opacity:98},
 {id:'aurora',name:'Aurora',panel:'rgba(6,78,59,.25)',message:'linear-gradient(135deg,#064e3b,#164e63)',text:'#ecfdf5',accent:'#6ee7b7',radius:24,style:'gradient',opacity:100},
 {id:'ocean',name:'Deep Ocean',panel:'rgba(8,47,73,.3)',message:'rgba(8,47,73,.96)',text:'#ecfeff',accent:'#38bdf8',radius:18,style:'glass',opacity:96},
 {id:'crimson',name:'Crimson News',panel:'transparent',message:'rgba(69,10,10,.96)',text:'#fff7ed',accent:'#fb7185',radius:6,style:'news',opacity:98},
 {id:'breaking',name:'Breaking News',panel:'transparent',message:'linear-gradient(90deg,#7f1d1d,#991b1b)',text:'#fff',accent:'#fbbf24',radius:3,style:'breaking',opacity:100},
 {id:'mint',name:'Mint Card',panel:'transparent',message:'rgba(236,253,245,.98)',text:'#064e3b',accent:'#10b981',radius:18,style:'minimal',opacity:98},
 {id:'slate',name:'Slate Pro',panel:'rgba(15,23,42,.2)',message:'rgba(30,41,59,.97)',text:'#f8fafc',accent:'#94a3b8',radius:12,style:'solid',opacity:98},
 {id:'sunset',name:'Sunset Glow',panel:'transparent',message:'linear-gradient(135deg,#7c2d12,#9d174d)',text:'#fff7ed',accent:'#fdba74',radius:22,style:'gradient',opacity:100},
 {id:'mono',name:'Mono Outline',panel:'transparent',message:'rgba(3,7,18,.9)',text:'#f9fafb',accent:'#f9fafb',radius:0,style:'outline',opacity:96},
 {id:'gaming',name:'Gaming HUD',panel:'transparent',message:'rgba(17,24,39,.97)',text:'#f0fdf4',accent:'#a3e635',radius:8,style:'gaming',opacity:98},
 {id:'bubble',name:'Social Bubble',panel:'transparent',message:'rgba(30,64,175,.94)',text:'#fff',accent:'#93c5fd',radius:28,style:'bubble',opacity:96},
 {id:'lavender',name:'Lavender Soft',panel:'transparent',message:'rgba(245,243,255,.98)',text:'#312e81',accent:'#8b5cf6',radius:24,style:'minimal',opacity:98},
];
const themeTypography:Record<string,{fontSize:number;nameSize:number}>={
 neon:{fontSize:24,nameSize:18},gold:{fontSize:26,nameSize:20},royal:{fontSize:25,nameSize:19},
 minimal:{fontSize:22,nameSize:17},cyber:{fontSize:23,nameSize:18},aurora:{fontSize:24,nameSize:18},
 ocean:{fontSize:24,nameSize:18},crimson:{fontSize:25,nameSize:19},breaking:{fontSize:28,nameSize:21},
 mint:{fontSize:22,nameSize:17},slate:{fontSize:23,nameSize:18},sunset:{fontSize:26,nameSize:20},
 mono:{fontSize:22,nameSize:17},gaming:{fontSize:23,nameSize:18},bubble:{fontSize:24,nameSize:18},
 lavender:{fontSize:22,nameSize:17},
};
const initialPanel:Rect={x:28,y:52,width:900,height:380};
const initialMessage:Rect={x:40,y:130,width:760,height:170};
const initialAuthor:Rect={x:40,y:45,width:760,height:72};
const initialBadge:Rect={x:104,y:126,width:300,height:46};
const handles:ResizeHandle[]=['nw','n','ne','e','se','s','sw','w'];
export function ChatEditorPanel({messages,overlayToken}:{messages:ChatMessage[];overlayToken:string}) {
 const [theme,setTheme]=useState('neon');
 const activeTheme=themes.find(t=>t.id===theme)||themes[0];
 const [font,setFont]=useState('Alexandria');
 const [fontSize,setFontSize]=useState(24);
 const [nameSize,setNameSize]=useState(18);
 const [duration,setDuration]=useState(7);
 const [animation,setAnimation]=useState('slide');
 const [sound,setSound]=useState(true);
 const [soundVolume,setSoundVolume]=useState(25);
 const [textColor,setTextColor]=useState('');
 const [panelColor,setPanelColor]=useState('');
 const [messageColor,setMessageColor]=useState('');
 const [panelOpacity,setPanelOpacity]=useState(0);
 const [messageOpacity,setMessageOpacity]=useState(100);
 const [panelRadius,setPanelRadius]=useState(24);
 const [messageRadius,setMessageRadius]=useState(22);
 const [panelVisible,setPanelVisible]=useState(false);
 const [panel,setPanel]=useState<Rect>(initialPanel);
 const [message,setMessage]=useState<Rect>(initialMessage);
 const [author,setAuthor]=useState<Rect>(initialAuthor);
 const [badge,setBadge]=useState<Rect>(initialBadge);
 const [badgeColor,setBadgeColor]=useState('#d4af37');
 const [configLoaded,setConfigLoaded]=useState(false);
 const [selected,setSelected]=useState<LayerKey>('message');
 const [layerOrder,setLayerOrder]=useState<LayerKey[]>(['panel','message','badge','author']);
 const [layerVisibility,setLayerVisibility]=useState<Record<LayerKey,boolean>>({panel:true,message:true,author:true,badge:true});
 const [layerLocks,setLayerLocks]=useState<Record<LayerKey,boolean>>({panel:false,message:false,author:false,badge:false});
 const [showGrid,setShowGrid]=useState(true);
 const [drag,setDrag]=useState<{layer:LayerKey;mode:'move'|ResizeHandle;startX:number;startY:number;origin:Rect}|null>(null);
 const stageRef=useRef<HTMLDivElement>(null);
 const [previewOn,setPreviewOn]=useState(true);
 const livePreview=messages[messages.length-1] || {id:'preview',authorName:'أحمد المشاهد',authorAvatar:null,authorChannelId:null,text:'مساء الخير يا جماعة، بث رائع!',publishedAt:new Date().toISOString()};
 const preview=livePreview;
 const quotaUrl='https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas?authuser=3&project=ultra-physics-517511-f9';
 const config=useMemo(()=>({
   theme,font,fontSize,nameSize,duration,animation,sound,soundVolume,
   textColor:textColor||activeTheme.text,
   bgColor:messageColor||activeTheme.message,
   accent:activeTheme.accent,
   panelColor:panelColor||activeTheme.panel,
   panelOpacity,panelRadius,messageRadius,
   panelVisible,panel,message,author,badge,badgeColor,layerOrder,layerVisibility,layerLocks,
   messageOpacity,
 }),[theme,font,fontSize,nameSize,duration,animation,sound,soundVolume,textColor,activeTheme,messageColor,panelColor,panelOpacity,panelRadius,messageRadius,panelVisible,panel,message,author,badge,badgeColor,layerOrder,layerVisibility,layerLocks,messageOpacity]);
 useEffect(()=>{
   let cancelled=false;
   fetch('/api/chat-overlay/config',{credentials:'include'}).then(r=>r.ok?r.json():null).then(data=>{
     if(cancelled)return;
     const c=data?.config;
     if(c){
       if(typeof c.theme==='string')setTheme(c.theme);
       if(typeof c.font==='string')setFont(c.font);
       if(typeof c.fontSize==='number')setFontSize(c.fontSize);
       if(typeof c.nameSize==='number')setNameSize(c.nameSize);
       if(typeof c.duration==='number')setDuration(c.duration);
       if(typeof c.animation==='string')setAnimation(c.animation);
       if(typeof c.sound==='boolean')setSound(c.sound);
       if(typeof c.soundVolume==='number')setSoundVolume(c.soundVolume);
       if(typeof c.textColor==='string')setTextColor(c.textColor);
       if(typeof c.panelColor==='string')setPanelColor(c.panelColor);
       if(typeof c.bgColor==='string')setMessageColor(c.bgColor);
       if(typeof c.panelOpacity==='number')setPanelOpacity(c.panelOpacity);
       if(typeof c.messageOpacity==='number')setMessageOpacity(c.messageOpacity);
       if(typeof c.panelRadius==='number')setPanelRadius(c.panelRadius);
       if(typeof c.messageRadius==='number')setMessageRadius(c.messageRadius);
       if(typeof c.panelVisible==='boolean')setPanelVisible(c.panelVisible);
       if(c.panel)setPanel(c.panel);
       if(c.message)setMessage(c.message);
       if(c.author)setAuthor(c.author);
       if(c.badge)setBadge(c.badge);
       if(typeof c.badgeColor==='string')setBadgeColor(c.badgeColor);
       if(Array.isArray(c.layerOrder))setLayerOrder(c.layerOrder.filter((k:unknown):k is LayerKey=>['panel','message','author','badge'].includes(String(k))));
       if(c.layerVisibility)setLayerVisibility(v=>({...v,...c.layerVisibility}));
       if(c.layerLocks)setLayerLocks(v=>({...v,...c.layerLocks}));
     }
     setConfigLoaded(true);
   }).catch(()=>setConfigLoaded(true));
   return()=>{cancelled=true};
 },[]);
 useEffect(()=>{
   if(!configLoaded)return;
   const timer=window.setTimeout(()=>{
     fetch('/api/chat-overlay/config',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(config)}).catch(()=>{});
   },180);
   return()=>window.clearTimeout(timer);
 },[config,configLoaded]);
 const overlayUrl=`${window.location.origin}/overlay/chat?token=${encodeURIComponent(overlayToken)}&cfg=${encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(config)))))}`;
 const copy=()=>void navigator.clipboard?.writeText(overlayUrl);
 const obsPreviewUrl=`${overlayUrl}&preview=1`;
 const openObsPreview=()=>{void navigator.clipboard?.writeText(obsPreviewUrl);window.open(obsPreviewUrl,'_blank','noopener,noreferrer');};
 const start=(e:ReactPointerEvent,layer:LayerKey,mode:'move'|ResizeHandle)=>{
   e.preventDefault();e.stopPropagation();if(layerLocks[layer])return;
   const rect=layer==='panel'?panel:layer==='author'?author:layer==='badge'?badge:message;
   setSelected(layer);setDrag({layer,mode,startX:e.clientX,startY:e.clientY,origin:{...rect}});
 };
 useEffect(()=>{
   if(!drag)return;
   const move=(e:PointerEvent)=>{
     const rect=stageRef.current?.getBoundingClientRect();if(!rect)return;
     const dx=(e.clientX-drag.startX)*1920/rect.width,dy=(e.clientY-drag.startY)*1080/rect.height;
     const a=drag.origin;let x=a.x,y=a.y,width=a.width,height=a.height;
     if(drag.mode==='move'){x=Math.max(0,Math.min(1920-a.width,a.x+dx));y=Math.max(0,Math.min(1080-a.height,a.y+dy));}
     else{
       if(drag.mode.includes('e'))width=Math.max(drag.layer==='badge'?20:180,a.width+dx);
       if(drag.mode.includes('s'))height=Math.max(drag.layer==='badge'?12:80,a.height+dy);
       if(drag.mode.includes('w')){const shift=Math.min(dx,a.width-(drag.layer==='badge'?20:180));x=a.x+shift;width=a.width-shift;}
       if(drag.mode.includes('n')){const shift=Math.min(dy,a.height-(drag.layer==='badge'?12:80));y=a.y+shift;height=a.height-shift;}
       width=Math.min(width,1920-x);height=Math.min(height,1080-y);
     }
     const next={x,y,width,height};
     if(drag.layer==='panel')setPanel(next);else if(drag.layer==='author')setAuthor(next);else if(drag.layer==='badge')setBadge(next);else setMessage(next);
   };
   const up=()=>setDrag(null);
   window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
   return()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up)};
 },[drag,panel,message,author,badge]);
 const reset=()=>{setPanel(initialPanel);setMessage(initialMessage);setAuthor(initialAuthor);setBadge(initialBadge);setBadgeColor('#d4af37');setSelected('message')};
 const bgFor=(layer:LayerKey)=>layer==='panel'?(panelColor||activeTheme.panel):(messageColor||activeTheme.message);
 const boxStyle=(layer:LayerKey)=>{const r=layer==='panel'?panel:layer==='author'?author:layer==='badge'?badge:message;return {position:'absolute' as const,left:`${r.x/1920*100}%`,top:`${r.y/1080*100}%`,width:`${r.width/1920*100}%`,height:`${r.height/1080*100}%`,background:layer==='panel'?(panelVisible?bgFor('panel'):'transparent'):layer==='author'?'transparent':layer==='badge'?badgeColor:bgFor('message'),opacity:layer==='panel'?panelOpacity/100:layer==='message'?messageOpacity/100:1,borderRadius:`${layer==='panel'?panelRadius:layer==='badge'?8:layer==='author'?0:messageRadius}px`,border:layer==='panel'?'1px solid rgba(255,255,255,.25)':layer==='author'?'1px dashed rgba(255,255,255,.35)':layer==='badge'?`1px solid ${badgeColor}`:`1px solid ${activeTheme.accent}`,boxSizing:'border-box' as const,backdropFilter:layer==='panel'?'blur(14px)':'none'};};
 const renderHandles=(layer:LayerKey)=><>{handles.map(h=>{
   const pos:Record<ResizeHandle,CSSProperties>={nw:{left:-6,top:-6,cursor:'nwse-resize'},n:{left:'50%',top:-6,transform:'translateX(-50%)',cursor:'ns-resize'},ne:{right:-6,top:-6,cursor:'nesw-resize'},e:{right:-6,top:'50%',transform:'translateY(-50%)',cursor:'ew-resize'},se:{right:-6,bottom:-6,cursor:'nwse-resize'},s:{left:'50%',bottom:-6,transform:'translateX(-50%)',cursor:'ns-resize'},sw:{left:-6,bottom:-6,cursor:'nesw-resize'},w:{left:-6,top:'50%',transform:'translateY(-50%)',cursor:'ew-resize'}};
   return <div key={h} onPointerDown={e=>start(e,layer,h)} style={{position:'absolute',width:13,height:13,borderRadius:4,background:'#f59e0b',border:'2px solid white',zIndex:30,...pos[h]}}/>;
 })}</>;
 const panelBox=boxStyle('panel'),messageBox=boxStyle('message'),authorBox=boxStyle('author'),badgeBox=boxStyle('badge');
 const layerNames:Record<LayerKey,string>={panel:'الخلفية',message:'صندوق التعليق',author:'اسم وصورة صاحب التعليق',badge:'المربع الفارغ'};
 const moveLayer=(key:LayerKey,delta:number)=>setLayerOrder(order=>{const next=[...order];const i=next.indexOf(key),j=i+delta;if(i<0||j<0||j>=next.length)return order;[next[i],next[j]]=[next[j],next[i]];return next});
 const toggleLayer=(key:LayerKey)=>setLayerVisibility(v=>({...v,[key]:!v[key]}));
 const toggleLock=(key:LayerKey)=>setLayerLocks(v=>({...v,[key]:!v[key]}));
 const layerZ=(key:LayerKey)=>10+layerOrder.indexOf(key);

 return <div className="space-y-5" dir="rtl">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-black text-white">محرر المحادثة المباشرة</h2><p className="mt-1 text-sm text-slate-400">محرر بصري مماثل لمحرر التخطيط المرئي: اسحب المربعات وكبّرها وصغّرها بالماوس.</p></div><div className="flex gap-2"><button onClick={reset} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-white"><RotateCcw className="ml-1 inline h-4 w-4"/>إعادة ضبط</button><button onClick={()=>setPreviewOn(v=>!v)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-white">{previewOn?<EyeOff className="ml-1 inline h-4 w-4"/>:<Eye className="ml-1 inline h-4 w-4"/>}{previewOn?'إخفاء المعاينة':'إظهار المعاينة'}</button></div></div>
  <div className="grid gap-4 xl:grid-cols-[.9fr_1.1fr]">
   <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
    <div><h3 className="font-bold text-white">ثيمات عصرية جاهزة</h3><p className="text-xs text-slate-400">كل ثيم يغيّر تصميم مربع الخلفية وبطاقة الكلام وألوان الاسم والرسالة.</p></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{themes.map(t=><button key={t.id} onClick={()=>{setTheme(t.id);setTextColor('');setPanelColor('');setMessageColor('');setPanelRadius(t.radius);setMessageRadius(t.radius);setMessageOpacity(t.opacity);setFontSize(themeTypography[t.id]?.fontSize??24);setNameSize(themeTypography[t.id]?.nameSize??18)}} className={`rounded-xl border p-2 text-right transition ${theme===t.id?'border-amber-400 bg-amber-400/10':'border-slate-700 hover:border-slate-500'}`}><div className="mb-2 flex h-12 items-center gap-2 rounded-lg p-2" style={{background:t.message,border:`1px solid ${t.accent}`,borderRadius:t.radius}}><span className="h-5 w-5 rounded-full" style={{background:t.accent}}/><span className="h-2 flex-1 rounded" style={{background:t.text}}/></div><span className="text-xs font-bold text-slate-200">{t.name}</span></button>)}</div>
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="text-xs text-slate-300">الطبقة المحددة<select value={selected} onChange={e=>setSelected(e.target.value as LayerKey)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2"><option value="author">اسم وصورة صاحب التعليق</option><option value="badge">المربع الفارغ أسفل الاسم</option><option value="message">صندوق الكلام</option><option value="panel">المربع الخلفي</option></select></label>
     <label className="text-xs text-slate-300">الخط<select value={font} onChange={e=>setFont(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2"><option>Alexandria</option><option>Cairo</option><option>Rubik</option><option>Tajawal</option><option>Outfit</option><option>Tahoma</option></select></label>
     <label className="text-xs text-slate-300">حجم الكلام {fontSize}px<input type="range" min="14" max="44" value={fontSize} onChange={e=>setFontSize(+e.target.value)} className="mt-2 w-full"/></label>
     <label className="text-xs text-slate-300">حجم اسم المشاهد {nameSize}px<input type="range" min="12" max="36" value={nameSize} onChange={e=>setNameSize(+e.target.value)} className="mt-2 w-full"/></label>
     <label className="text-xs text-slate-300">لون المربع الفارغ<input type="color" value={badgeColor} onChange={e=>setBadgeColor(e.target.value)} className="mt-1 block h-9 w-full rounded bg-transparent"/></label>
     <label className="text-xs text-slate-300">شفافية بطاقة الكلام {messageOpacity}%<input type="range" min="0" max="100" value={messageOpacity} onChange={e=>setMessageOpacity(+e.target.value)} className="mt-2 w-full"/></label>
     <label className="text-xs text-slate-300">استدارة الزوايا {messageRadius}px<input type="range" min="0" max="40" value={messageRadius} onChange={e=>setMessageRadius(+e.target.value)} className="mt-2 w-full"/></label>
     <label className="text-xs text-slate-300">لون الكلام<input type="color" value={textColor||activeTheme.text} onChange={e=>setTextColor(e.target.value)} className="mt-1 block h-9 w-full rounded bg-transparent"/></label>
     <label className="text-xs text-slate-300">لون بطاقة الكلام<input type="color" value={messageColor&&messageColor.startsWith('#')?messageColor:'#111827'} onChange={e=>setMessageColor(e.target.value)} className="mt-1 block h-9 w-full rounded bg-transparent"/></label>
     <label className="text-xs text-slate-300">مدة ظهور الرسالة {duration} ث<input type="range" min="3" max="30" value={duration} onChange={e=>setDuration(+e.target.value)} className="mt-2 w-full"/></label>
     <label className="text-xs text-slate-300">حركة الظهور<select value={animation} onChange={e=>setAnimation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2"><option value="slide">انزلاق</option><option value="fade">تلاشي</option><option value="pop">انبثاق</option><option value="rise">صعود</option></select></label>
     <label className="text-xs text-slate-300">شفافية الخلفية {panelOpacity}%<input type="range" min="0" max="100" value={panelOpacity} onChange={e=>setPanelOpacity(+e.target.value)} className="mt-2 w-full"/></label>
     <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={panelVisible} onChange={e=>setPanelVisible(e.target.checked)}/>إظهار المربع الخلفي</label>
     <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={sound} onChange={e=>setSound(e.target.checked)}/>صوت تنبيه</label>
    </div>
    <div className="flex items-center gap-3"><label className="flex-1 text-xs text-slate-300">مستوى الصوت {soundVolume}%<input type="range" min="0" max="100" value={soundVolume} onChange={e=>setSoundVolume(+e.target.value)} className="mt-2 w-full"/></label><Volume2 className="h-5 w-5 text-slate-400"/></div>
    <p className="text-[11px] leading-5 text-cyan-200">الخلفية الخارجية شفافة دائماً. يمكنك إظهار المربع الخلفي كطبقة مستقلة والتحكم في شفافيته.</p>
   </section>
   <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
    <div className="flex items-center justify-between"><h3 className="font-bold text-white">مساحة العمل 1920 × 1080</h3><span className="text-xs text-slate-400">اسحب العنصر للتحريك ومقابضه الثمانية لتغيير الحجم</span></div>
    <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 p-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="text-sm font-black text-cyan-100">معاينة التصميم على OBS</h4><p className="mt-1 text-[11px] text-slate-400">معاينة مستقلة بتصميم المحادثة الحالي، دون نظام اختبار التعليقات القديم.</p></div><button onClick={openObsPreview} className="rounded-lg bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950"><ExternalLink className="ml-1 inline h-4 w-4"/>عرض التصميم على OBS</button></div></div>
    <div ref={stageRef} className="relative mx-auto w-full overflow-hidden rounded-xl border border-slate-600 select-none" style={{aspectRatio:'16 / 9',backgroundColor:'#172033',backgroundImage:showGrid?'linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px)':'none',backgroundSize:'32px 32px',touchAction:'none'}}>
     {previewOn&&<>
      {layerVisibility.panel&&panelVisible&&<div onPointerDown={e=>start(e,'panel','move')} style={{...panelBox,zIndex:layerZ('panel'),background:bgFor('panel'),border:'1px dashed rgba(255,255,255,.65)',cursor:layerLocks.panel?'default':'move'}}>{selected==='panel'&&!layerLocks.panel&&renderHandles('panel')}</div>}
      {layerVisibility.author&&<div onPointerDown={e=>start(e,'author','move')} style={{...authorBox,zIndex:layerZ('author'),cursor:layerLocks.author?'default':'move',display:'flex',alignItems:'center',gap:14,padding:'6px 10px',boxSizing:'border-box'}}>
       <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-slate-500" style={{border:`3px solid ${activeTheme.accent}`,boxShadow:`0 0 18px ${activeTheme.accent}88`}}>{preview.authorAvatar&&<img src={preview.authorAvatar} className="h-full w-full object-cover"/>}</div>
       <div style={{display:'flex',flexDirection:'column',alignItems:'flex-start',gap:5,minWidth:0}}>
        <strong style={{fontFamily:font,fontSize:`${nameSize}px`,color:activeTheme.accent,textShadow:'0 1px 4px #000',lineHeight:1.1}}>{preview.authorName}</strong>
       </div>
       {selected==='author'&&!layerLocks.author&&renderHandles('author')}
      </div>}
      {layerVisibility.badge&&<div onPointerDown={e=>start(e,'badge','move')} style={{...badgeBox,zIndex:layerZ('badge'),cursor:layerLocks.badge?'default':'move'}}>{selected==='badge'&&!layerLocks.badge&&renderHandles('badge')}</div>}
      {layerVisibility.message&&<div onPointerDown={e=>start(e,'message','move')} style={{...messageBox,zIndex:layerZ('message'),background:bgFor('message'),color:textColor||activeTheme.text,border:`2px solid ${activeTheme.accent}`,cursor:'move',padding:'12px 16px',overflow:'hidden',boxShadow:'0 12px 30px rgba(0,0,0,.28)',display:'block',minHeight:Math.max(70,message.height),height:'auto',maxHeight:500,boxSizing:'border-box'}}>
       <div style={{fontFamily:font,fontSize:`${fontSize}px`,overflowWrap:'anywhere',whiteSpace:'pre-wrap',lineHeight:1.45}}>{preview.text}</div>
       {selected==='message'&&!layerLocks.message&&renderHandles('message')}
      </div>}
     </>}
    </div>
    <div className="rounded-xl border border-slate-700 bg-slate-950/80 p-3 space-y-2"><div className="flex items-center justify-between"><h4 className="text-sm font-black text-white">نظام الطبقات</h4><span className="text-[10px] text-slate-400">من الخلف إلى الأمام</span></div>{([...layerOrder].reverse()).map(key=><div key={key} className={`flex items-center gap-2 rounded-lg border p-2 ${selected===key?'border-amber-400 bg-amber-400/10':'border-slate-700 bg-slate-900'}`}><button onClick={()=>setSelected(key)} className="flex-1 text-right text-xs font-bold text-slate-100">{layerNames[key]}</button><button onClick={()=>moveLayer(key,1)} className="rounded bg-slate-800 px-2 py-1 text-xs text-white">↑</button><button onClick={()=>moveLayer(key,-1)} className="rounded bg-slate-800 px-2 py-1 text-xs text-white">↓</button><button onClick={()=>toggleLayer(key)} className="rounded bg-slate-800 px-2 py-1 text-xs text-white">{layerVisibility[key]?'◉':'○'}</button><button onClick={()=>toggleLock(key)} className="rounded bg-slate-800 px-2 py-1 text-xs text-white">{layerLocks[key]?'🔒':'🔓'}</button></div>)}</div>
    <div className="flex flex-wrap gap-2"><button onClick={()=>setSelected('author')} className="rounded-lg bg-slate-800 px-3 py-2 text-xs text-white">تحديد الاسم والصورة</button><button onClick={()=>setSelected('badge')} className={`rounded-lg px-3 py-2 text-xs ${selected==='badge'?'bg-amber-500 text-slate-950':'bg-slate-800 text-white'}`}>تحديد المربع الفارغ</button><button onClick={()=>setSelected('message')} className={`rounded-lg px-3 py-2 text-xs ${selected==='message'?'bg-amber-500 text-slate-950':'bg-slate-800 text-white'}`}><Move className="ml-1 inline h-3 w-3"/>تحديد الكلام</button><button onClick={()=>setSelected('panel')} className={`rounded-lg px-3 py-2 text-xs ${selected==='panel'?'bg-amber-500 text-slate-950':'bg-slate-800 text-white'}`}><Maximize2 className="ml-1 inline h-3 w-3"/>تحديد المربع الخلفي</button><button onClick={()=>setShowGrid(v=>!v)} className="rounded-lg bg-slate-800 px-3 py-2 text-xs text-white">{showGrid?'إخفاء الشبكة':'إظهار الشبكة'}</button><button onClick={copy} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-slate-950"><Copy className="ml-1 inline h-4 w-4"/>نسخ رابط OBS المباشر</button><button onClick={openObsPreview} className="rounded-lg border border-cyan-400/50 bg-cyan-400/10 px-3 py-2 text-xs font-bold text-cyan-100"><ExternalLink className="ml-1 inline h-4 w-4"/>عرض التصميم على OBS</button></div><p className="text-[10px] leading-5 text-slate-400">يفتح رابط معاينة مستقل للـ OBS؛ أضفه كمصدر Browser Source، ويظل رابط المحادثة المباشرة منفصلاً.</p>
    <div className="flex flex-wrap gap-2 text-xs text-slate-400"><span>الموضع: {Math.round(message.x)}، {Math.round(message.y)}</span><span>الحجم: {Math.round(message.width)} × {Math.round(message.height)}</span><span>التعليقات: {messages.length}</span><span>المزامنة: {configLoaded?'تلقائية مباشرة':'جارٍ تحميل الإعدادات'}</span></div>
    <p className="break-all text-[10px] text-slate-500">{overlayUrl}</p>
   </section>
  </div>
 </div>;
}
