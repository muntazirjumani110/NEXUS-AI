/** NEXUS AI Step 15: short original synthesized feedback with bundled WAVs.
 * Browser audio must be unlocked from a real click/tap (camera/scan button).
 * Never play success audio until attendance is actually saved in the demo.
 */
const SOUND_KEY='nexus-step15-sounds';
const SOUND_FILES={
  'qr-success':'/sounds/qr-scan.wav',
  'face-ready':'/sounds/face-detected.wav',
  'attendance-saved':'/sounds/attendance-success.wav',
  'scan-rejected':'/sounds/scan-rejected.wav',
};
let context=null;
let loading=null;
const buffers=new Map();
const playedAt=new Map();

export function soundsEnabled(){
  try{return localStorage.getItem(SOUND_KEY)!=='off';}catch{return true;}
}
export function saveSoundPreference(on){
  try{localStorage.setItem(SOUND_KEY,on?'on':'off');}catch{/* Optional local preference. */}
}
export function unlockSounds(){
  if(typeof window==='undefined')return;
  try{
    const Ctor=window.AudioContext||window.webkitAudioContext;
    if(!Ctor)return;
    if(!context||context.state==='closed')context=new Ctor();
    if(context.state==='suspended')context.resume().catch(()=>{});
    // Prefetch the short sounds once. If unavailable, synthesized tones are
    // generated instead. WAV files are original and bundled; no outside API.
    if(!loading){
      loading=Promise.all(Object.entries(SOUND_FILES).map(async ([kind,url])=>{
        try{
          const response=await fetch(url);
          if(!response.ok) return;
          const audio=await response.arrayBuffer();
          const decoded=await context.decodeAudioData(audio);
          buffers.set(kind,decoded);
        }catch{/* A synthesized beep remains available offline. */}
      })).catch(()=>{});
    }
  }catch{/* Audio must never block attendance. */}
}
function tone(frequency,offset,duration,gainValue=0.04,type='sine'){
  if(!context||context.state!=='running')return;
  const start=context.currentTime+offset;
  const oscillator=context.createOscillator();
  const gain=context.createGain();
  oscillator.type=type;
  oscillator.frequency.setValueAtTime(frequency,start);
  gain.gain.setValueAtTime(0.0001,start);
  gain.gain.exponentialRampToValueAtTime(gainValue,start+0.009);
  gain.gain.exponentialRampToValueAtTime(0.0001,start+duration);
  oscillator.connect(gain);gain.connect(context.destination);
  oscillator.start(start);oscillator.stop(start+duration+0.018);
}
export function playScanSound(kind,enabled=true){
  if(!enabled||typeof window==='undefined'||!context||context.state!=='running')return;
  const now=Date.now();
  const cooldown=kind==='face-ready'?3500:kind==='attendance-saved'?1200:650;
  if(now-(playedAt.get(kind)||0)<cooldown)return;
  playedAt.set(kind,now);
  try{
    const buffer=buffers.get(kind);
    if(buffer){
      const source=context.createBufferSource();
      const gain=context.createGain();
      source.buffer=buffer;
      gain.gain.value=kind==='face-ready'?0.50:0.68;
      source.connect(gain).connect(context.destination);
      source.start();
      return;
    }
    // Works even if WAV fetch/decode fails or user has no network.
    if(kind==='qr-success')tone(970,0,0.085,0.06,'triangle');
    else if(kind==='face-ready')tone(735,0,0.08,0.034);
    else if(kind==='attendance-saved'){
      tone(720,0,0.13,0.05);
      tone(990,0.14,0.16,0.05);
    }else if(kind==='scan-rejected')tone(230,0,0.18,0.04,'triangle');
  }catch{/* Sound is supplementary, not an authentication state. */}
}


 // Single success beep for confirmed attendance or exam save.
 export function playSuccessBeep(enabled=soundsEnabled()){
  if(!enabled)return;

  try{
   if(context && context.state==='running'){
    tone(950,0,0.13,0.07,'sine');
   }
  }catch{
   // Audio errors must never interrupt attendance or exam saving.
  }
 }
