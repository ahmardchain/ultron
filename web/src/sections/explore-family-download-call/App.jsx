import {useEffect,useRef} from 'react';
import illustration from './illustration';
import motion from './motion.json';
function Garden(){
 const ref=useRef(null);
 useEffect(()=>{
  const nodes=[...ref.current.querySelectorAll('svg [style]')];
  const duration=motion.at(-1).time+100;
  const animations=nodes.map((node,index)=>node.animate([...motion.map(frame=>({transform:frame.transforms[index],offset:frame.time/duration})),{transform:motion[0].transforms[index],offset:1}],{duration,iterations:Infinity,easing:'linear'}));
  return ()=>animations.forEach(a=>a.cancel());
 },[]);
 return <div ref={ref} className="garden" aria-hidden="true" dangerouslySetInnerHTML={{__html:illustration}}/>;
}
export default function App(){return <section className="family-callout" aria-labelledby="explore-title"><div className="inner"><Garden/><div className="content"><div className="copy"><h1 id="explore-title">Explore Family</h1><p>Family is a beautiful self-custody Ethereum wallet designed to make crypto easy for everyone.</p></div><a className="download" href="https://apps.apple.com/us/app/family-ethereum-wallet/id1606779267"><span>Download for iOS <svg width="18" height="15" viewBox="0 0 18 15" fill="none"><path fillRule="evenodd" clipRule="evenodd" d="M9.94417 0.373474L17.2534 7.49997L9.94417 14.6265L8.7225 13.3735L13.8492 8.37497H0L0 6.62497L13.8492 6.62497L8.7225 1.62647L9.94417 0.373474Z" fill="currentColor"/></svg></span></a></div></div></section>}
