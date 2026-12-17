import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents.ts';

type Msg={id:string;authorName:string;authorAvatar:string|null;authorChannelId:string|null;text:string;publishedAt:string};
type Rect={x:number;y:number;width:number;height:number};
type Config={
 font:string;fontSize:number;nameSize:number;duration:number;animation:string;sound:boolean;soundVolume:number;
 textColor:string;bgColor:string;width:number;x:number;y:number;accent:string;
 panelColor?:string;panelOpacity?:number;panelRadius?:number;messageRadius?:number;panelVisible?:boolean;
 panel?:Rect;message?:Rect;author?:Rect;messageOpacity?:number;themeStyle?:string;
 badge?:Rect;badgeColor?:string;layerOrder?:string[];layerVisibility?:Record<string,boolean>;
};
const defaults:Config={
 font:'Alexandria',fontSize:24,nameSize:18,duration:7,animation:'slide',sound:true,soundVolume:25,
 textColor:'#fff',bgColor:'rgba(13,20,39,.88)',width:760,x:4,y:70,accent:'#65e8f9',
 panelColor:'transparent',panelOpacity:0,panelRadius:24,messageRadius:22,panelVisible:false,
 panel:{x:28,y:52,width:900,height:380},author:{x:40,y:45,width:760,height:72},badge:{x:104,y:126,width:300,height:46},message:{x:40,y:130,width:760,height:170},messageOpacity:100,
};
export function ChatOverlayView(){
 const params=useMemo(()=>new URLSearchParams(window.location.search),[]);
 const token=params.get('token')||'';
 const previewMode=params.get('preview')==='1';
 const cfg=useMemo(()=>{try{return {...defaults,...JSON.parse(decodeURIComponent(escape(atob(params.get('cfg')||''))))} as Config}catch{return defaults}},[params]);
 const [liveCfg,setLiveCfg]=useState<Config>(cfg);
 const activeCfg=liveCfg||cfg;
 const [queue,setQueue]=useState<Msg[]>([]);
 const [active,setActive]=useState<Msg|null>(null);
 const onChat=useCallback((m:Msg)=>setQueue(q=>[...q.slice(-49),m]),[]);
 const onOverlayConfig=useCallback((next:Record<string,unknown>)=>setLiveCfg(prev=>({...prev,...next}) as Config),[]);
 const {authError}=useRealtimeEvents({role:'overlay',token,enabled:!previewMode,onChatMessage:onChat,onChatOverlayConfig:onOverlayConfig});
 useEffect(()=>{
  if(!token)return;
  fetch(`/api/overlay/chat-config?token=${encodeURIComponent(token)}`).then(r=>r.ok?r.json():null).then(data=>{
   if(data?.config)setLiveCfg(prev=>({...prev,...data.config}) as Config);
  }).catch(()=>{});
 },[token]);
 useEffect(()=>{
  if(!previewMode)return;
  const samples:Record<string,Msg>={
   normal:{id:'obs-test-normal',authorName:'مشاهد تجريبي',authorAvatar:null,authorChannelId:null,text:'مساء الخير يا جماعة، البث رائع والصوت واضح ❤️',publishedAt:new Date().toISOString()},
   long:{id:'obs-test-long',authorName:'مشاهد يختبر طول الرسالة',authorAvatar:null,authorChannelId:null,text:'هذه رسالة تجريبية طويلة لاختبار التفاف النص داخل صندوق المحادثة على OBS، والتأكد من أن حجم الخط والمسافات والارتفاع مناسبون حتى مع التعليقات الطويلة التي تحتوي على أكثر من سطر.',publishedAt:new Date().toISOString()},
   emoji:{id:'obs-test-emoji',authorName:'محب القناة ⭐',authorAvatar:null,authorChannelId:null,text:'🔥👏❤️😍 مبروك يا أحمد! محتوى ممتاز جداً، مستمرين معاك للنهاية 🚀',publishedAt:new Date().toISOString()},
  };
  setActive(samples.normal);
 },[previewMode]);
 useEffect(()=>{if(!previewMode&&!active&&queue.length){setActive(queue[0]);setQueue(q=>q.slice(1))}},[active,queue,previewMode]);
 useEffect(()=>{
  if(!active||previewMode)return;
  if(activeCfg.sound){try{const Ctx=window.AudioContext;const ctx=new Ctx();const osc=ctx.createOscillator();const gain=ctx.createGain();osc.type='sine';osc.frequency.value=740;gain.gain.value=Math.max(0,Math.min(1,activeCfg.soundVolume/100))*0.055;osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.075);osc.onended=()=>void ctx.close()}catch{}}
  const t=window.setTimeout(()=>setActive(null),Math.max(3,activeCfg.duration)*1000);return()=>window.clearTimeout(t);
 },[active,activeCfg,previewMode]);
 useEffect(()=>{document.documentElement.style.background='transparent';document.body.style.background='transparent';return()=>{document.documentElement.style.background='';document.body.style.background=''}},[]);
 if(authError&&!previewMode)return <div className="p-3 text-xs text-red-300">{authError}</div>;
 if(!active)return <div className="h-screen w-screen bg-transparent"/>;
 const motion=activeCfg.animation==='fade'?'chatFade':activeCfg.animation==='pop'?'chatPop':activeCfg.animation==='rise'?'chatRise':'chatSlide';
 const panel=activeCfg.panel||defaults.panel!;
 const message=activeCfg.message||{x:cfg.x*19.2,y:cfg.y*10.8,width:cfg.width,height:220};
 const panelStyle:CSSProperties={
  position:'absolute',left:`${panel.x/1920*100}%`,top:`${panel.y/1080*100}%`,
  width:`${panel.width/1920*100}%`,height:`${panel.height/1080*100}%`,
  background:activeCfg.panelColor||'transparent',opacity:(activeCfg.panelOpacity??0)/100,
  borderRadius:activeCfg.panelRadius??24,backdropFilter:'blur(14px)',pointerEvents:'none',
 };
 const messageStyle:CSSProperties={
  position:'absolute',left:`${message.x/1920*100}%`,top:`${message.y/1080*100}%`,
  width:`${message.width/1920*100}%`,height:`${message.height/1080*100}%`,
  background:activeCfg.bgColor,color:activeCfg.textColor,fontFamily:activeCfg.font,
  border:`1px solid ${activeCfg.accent}`,borderRadius:activeCfg.messageRadius??22,
  opacity:(activeCfg.messageOpacity??100)/100,boxSizing:'border-box',padding:'2%',
  overflow:'hidden',display:'flex',flexDirection:'column',justifyContent:'center',gap:8,
  boxShadow:'0 12px 30px rgba(0,0,0,.24)',pointerEvents:'none',
 };
 return <div className="relative h-screen w-screen overflow-hidden bg-transparent" style={{background:'transparent'}} dir="rtl">
  {activeCfg.layerVisibility?.panel!==false&&activeCfg.panelVisible&&<div style={{...panelStyle,zIndex:10+(activeCfg.layerOrder||['panel','message','badge','author']).indexOf('panel')}}/>}
  {activeCfg.layerVisibility?.author!==false&&<div key={active.id} className={motion} style={{zIndex:10+(activeCfg.layerOrder||['panel','message','badge','author']).indexOf('author'),position:'absolute',left:`${(activeCfg.author||defaults.author!).x/1920*100}%`,top:`${(activeCfg.author||defaults.author!).y/1080*100}%`,width:`${(activeCfg.author||defaults.author!).width/1920*100}%`,height:`${(activeCfg.author||defaults.author!).height/1080*100}%`,display:'flex',alignItems:'center',gap:14,padding:'6px 10px',boxSizing:'border-box',pointerEvents:'none'}}>
   {active.authorAvatar?<img src={active.authorAvatar} style={{width:50,height:50,borderRadius:'50%',objectFit:'cover',border:`3px solid ${activeCfg.accent}`,boxShadow:`0 0 18px ${activeCfg.accent}88`}}/>:<div style={{width:50,height:50,borderRadius:'50%',background:'rgba(100,116,139,.8)',border:`3px solid ${activeCfg.accent}`}}/>}
   <div style={{display:'flex',flexDirection:'column',alignItems:'flex-start',gap:5,minWidth:0}}>
    <strong style={{fontSize:activeCfg.nameSize,color:activeCfg.accent,fontFamily:activeCfg.font,textShadow:'0 1px 4px #000',lineHeight:1.1}}>{active.authorName}</strong>
   </div>
  </div>}
  {activeCfg.layerVisibility?.badge!==false&&<div style={{zIndex:10+(activeCfg.layerOrder||['panel','message','badge','author']).indexOf('badge'),position:'absolute',left:`${(activeCfg.badge||defaults.badge!).x/1920*100}%`,top:`${(activeCfg.badge||defaults.badge!).y/1080*100}%`,width:`${(activeCfg.badge||defaults.badge!).width/1920*100}%`,height:`${(activeCfg.badge||defaults.badge!).height/1080*100}%`,background:activeCfg.badgeColor||'#d4af37',border:`1px solid ${activeCfg.badgeColor||'#d4af37'}`,borderRadius:8,boxSizing:'border-box',pointerEvents:'none'}}/>}
  {activeCfg.layerVisibility?.message!==false&&<div key={`${active.id}-text`} className={motion} style={{...messageStyle,zIndex:10+(activeCfg.layerOrder||['panel','message','badge','author']).indexOf('message'),height:'auto',minHeight:70,maxHeight:'78vh',overflowY:'auto',display:'block',padding:'12px 16px'}}>
   <div style={{fontSize:activeCfg.fontSize,fontFamily:activeCfg.font,overflowWrap:'anywhere',whiteSpace:'pre-wrap',lineHeight:1.45}}>{active.text}</div>
  </div>}
  <style>{`html,body,#root{background:transparent!important}@keyframes chatSlide{from{opacity:0;transform:translateX(70px) scale(.96)}to{opacity:1;transform:translateX(0) scale(1)}}@keyframes chatFade{from{opacity:0}to{opacity:1}}@keyframes chatPop{0%{opacity:0;transform:scale(.75)}75%{transform:scale(1.04)}100%{opacity:1;transform:scale(1)}}@keyframes chatRise{from{opacity:0;transform:translateY(55px)}to{opacity:1;transform:translateY(0)}}.chatSlide{animation:chatSlide .55s cubic-bezier(.2,.8,.2,1)}.chatFade{animation:chatFade .5s ease}.chatPop{animation:chatPop .5s cubic-bezier(.2,.8,.2,1)}.chatRise{animation:chatRise .55s ease}`}</style>
 </div>;
}
