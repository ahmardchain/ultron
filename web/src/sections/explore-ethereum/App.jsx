import {useEffect,useState} from 'react';
import easyMarkup from './easy.html?raw';
const emojis=[1,2,3,4,5,6,7,8,9];
const colors=['#9553f9','#00c94d','#008dff','#008dff','#ff4bb2','#ffbf20','#ff7212','#ff4bb2','#008dff'];
function Caption({name,children}){return <div className="caption"><h5>{name}</h5><p>{children}</p></div>}
export default function App(){
 const [time,setTime]=useState(0);
 useEffect(()=>{const start=performance.now();let id=setInterval(()=>setTime((performance.now()-start)/1000),80);return()=>clearInterval(id)},[]);
 const cycle=time%9, backup=cycle<2.8?0:cycle<6.8?1:2;
 const speed=cycle<3?0:cycle<6?1:2, seconds=Math.max([54,36,15][speed],Math.round([60,45,20][speed]-(cycle%3)*[2,3,2][speed]));
 const emoji=Math.floor(time/1.1)%9, step=cycle<2.8?0:cycle<4?1:cycle<5.1?2:cycle<7.8?3:0;
 return <main><section className="explore"><h1>Explore Ethereum <span>in a whole new way.</span></h1><div className="grid">
 <article className="panel easy"><div className={'easy-art row-'+(Math.floor(time/2)%4)} dangerouslySetInnerHTML={{__html:easyMarkup}}/><Caption name="Easy">Whether you’re a beginner or seasoned pro, Family makes it easy.</Caption></article>
 <article className="panel secure"><div className="secure-art"><div className={'backup state-'+backup}><div>{backup>0&&<span className={backup===1?'spinner':'check'}>{backup===2?'✓':''}</span>}{['Back Up Now','Backing Up','Backing Up'][backup]}</div></div></div><Caption name="Secure">Your crypto, your control.<br/>Security at every stage.</Caption></article>
 <article className="panel fast"><div className="fast-art"><div className="transaction">{['Submitted','Pending','Completed'].map((label,i)=><div key={label} className={'transaction-row '+(step>i?'done':'')}><span className="node">{step>i?'✓':''}</span><span>{label}</span><span className="date">{step>i?'Oct 8 2026 · 14:42':''}</span></div>)}</div></div><Caption name="Fast">Uncompromising speed.<br/>Optimal performance, all the time.</Caption></article>
 <article className="panel powerful"><div className="power-art"><div className="speed-card"><div className="ghost">ate <span>ℹ</span></div><div className="speed-text" key={speed}><strong>{['Normal','Fast','Urgent'][speed]}</strong><span>~ {seconds} Secs</span></div><div className="speed-icons">{['◷','●','♨'].map((icon,i)=><span key={i} className={speed===i?'chosen':''}>{icon}</span>)}</div></div></div><Caption name="Powerful">Experience the full power of<br/>Ethereum with advanced features.</Caption></article>
 <article className="panel fun"><div className="fun-art"><div className="emoji-track" style={{transform:`translateX(calc(50% - 36px - ${(emoji+9)*92}px))`}}>{[...emojis,...emojis,...emojis].map((n,i)=><div className={'emoji '+(i===emoji+9?'active':'')} key={i} style={{background:colors[n-1]}}><img src={'https://assets.21st.dev/42nd/studio/1aaf82099220a7571fc031ea2d9000b528951f6431813028af41bc02efbe7c70/assets/emoji-'+n+'.png'} alt=""/>{n===8&&<img className="hat-bottom" src="https://assets.21st.dev/42nd/studio/1aaf82099220a7571fc031ea2d9000b528951f6431813028af41bc02efbe7c70/assets/emoji-10.png" alt=""/>}</div>)}</div></div><Caption name="Fun">Family takes fun seriously.<br/>Delightful interactions with every tap.</Caption></article>
 </div></section></main>
}
