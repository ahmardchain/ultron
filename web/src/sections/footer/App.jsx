import {useEffect, useRef, useState} from 'react';
import frames from './logo-frames.json';
import rest from './logo-rest.json';

const groups = [
  ['Developers', [['Documentation','/docs'],['ConnectKit','/docs/connectkit'],['GitHub','https://github.com/family']]],
  ['Resources', [['Audit Report','/media/family-wallet-audit-report-2024.pdf'],['Changelog','/changelog'],['Blog','/blog'],['FAQs','/faqs'],['Press Kit','/family-press-kit.zip']]],
  ['Company', [['Contact','mailto:support@family.co'],['X (Twitter)','https://twitter.com/family'],['Legal','/legal']]],
];
function destination(href) { return href.startsWith('/') ? `https://family.co${href}` : href; }
function Link({href,children,...props}) {
  const external = href.startsWith('https:');
  return <a href={destination(href)} target={external?'_blank':undefined} rel={external?'noopener noreferrer':undefined} download={href.endsWith('.zip')?'':undefined} {...props}>{children}</a>;
}
function FamilyMark() {
  const [paths,setPaths]=useState(rest);
  const raf=useRef();
  useEffect(()=>()=>cancelAnimationFrame(raf.current),[]);
  function animate() {
    cancelAnimationFrame(raf.current);
    const start=performance.now();
    function tick(now){
      const elapsed=now-start;
      let f=frames[0];
      for(const frame of frames){if(frame.t>elapsed)break; f=frame;}
      setPaths(f.paths);
      if(elapsed<frames.at(-1).t)raf.current=requestAnimationFrame(tick);
    }
    raf.current=requestAnimationFrame(tick);
  }
  function reset(){cancelAnimationFrame(raf.current);setPaths(rest);}
  return <div className="family-mark" onMouseEnter={animate} onMouseLeave={reset} aria-label="Family">
    <div><svg viewBox="0 0 1080 1080" aria-hidden="true">
      <defs><mask id="family-hole"><rect width="1080" height="1080" fill="white"/><path transform="translate(540 540) scale(.6)" d={paths[0]} fill="black"/></mask></defs>
      <g mask="url(#family-hole)"><path transform="translate(540 540) scale(.6)" d={paths[1]} fill="#848281"/></g>
    </svg></div>
  </div>;
}
function SocialIcon({kind}) {
  // Source vector assets; inline paths allow the authored hover color to inherit.
  const icons={github:<path fillRule="evenodd" d="M8.00621 0.5C3.85547 0.5 0.5 3.93749 0.5 8.19012C0.5 11.5895 2.64996 14.467 5.63253 15.4854C6.00543 15.562 6.14202 15.3199 6.14202 15.1163C6.14202 14.9381 6.12973 14.327 6.12973 13.6903C4.04169 14.1487 3.60687 12.7735 3.60687 12.7735C3.27131 11.8823 2.77411 11.6532 2.77411 11.6532C2.09069 11.1821 2.82389 11.1821 2.82389 11.1821C3.58198 11.2331 3.97977 11.9715 3.97977 11.9715C4.65074 13.1428 5.73194 12.8118 6.16691 12.6081C6.22899 12.1115 6.42796 11.7678 6.63922 11.5768C4.97386 11.3985 3.22168 10.7365 3.22168 7.78263C3.22168 6.94232 3.51975 6.25482 3.99206 5.72013C3.91754 5.5292 3.6565 4.73967 4.06673 3.68296C4.06673 3.68296 4.70052 3.47921 6.12958 4.47233C6.74141 4.30399 7.37238 4.21836 8.00621 4.21764C8.63999 4.21764 9.28607 4.30686 9.88268 4.47233C11.3119 3.47921 11.9457 3.68296 11.9457 3.68296C12.3559 4.73967 12.0947 5.5292 12.0202 5.72013C12.505 6.25482 12.7907 6.94232 12.7907 7.78263C12.7907 10.7365 11.0386 11.3857 9.36075 11.5768C9.63424 11.8187 9.87024 12.277 9.87024 13.0028C9.87024 14.034 9.85794 14.8617 9.85794 15.1162C9.85794 15.3199 9.99469 15.562 10.3674 15.4856C13.35 14.4668 15.5 11.5895 15.5 8.19012C15.5123 3.93749 12.1445 0.5 8.00621 0.5Z"/>,
  x:<path d="M10.4898 7.62738L17.0515 0H15.4966L9.79908 6.62275L5.24853 0H0L6.88133 10.0148L0 18.0132H1.55499L7.57167 11.0194L12.3774 18.0132H17.6259L10.4894 7.62738H10.4898ZM8.36005 10.103L7.66282 9.10575L2.11527 1.17057H4.50364L8.98058 7.57452L9.6778 8.57176L15.4973 16.8959H13.1089L8.36005 10.1034V10.103Z"/>,
  mail:<><path d="M0.003 1.884L8 5.882L15.997 1.884C15.9674 1.37444 15.7441 .895488 15.3728 .545227C15.0016 .194965 14.5104 0 14 0H2C1.48958 0 .998447 .194965 .627178 .545227C.255908 .895488 .0326041 1.37444 .003 1.884Z"/><path d="M16 4.118L8 8.118L0 4.118V10C0 10.5304 .210714 11.0391 .585786 11.4142C.960859 11.7893 1.46957 12 2 12H14C14.5304 12 15.0391 11.7893 15.4142 11.4142C15.7893 11.0391 16 10.5304 16 10V4.118Z"/></>};
  return <svg viewBox={kind==='x'?'0 0 18 19':kind==='mail'?'0 0 16 12':'0 0 16 16'} fill="currentColor" aria-hidden="true">{icons[kind]}</svg>;
}
export default function App(){return <main className="demo-root"><div className="section-container"><footer>
  <div className="footer-inner"><FamilyMark/><nav aria-label="Footer"><ul>{groups.map(([title,links])=><li key={title}><h5>{title}</h5><ul>{links.map(([label,href])=><li key={label}><Link href={href}><span>{label}</span></Link></li>)}</ul></li>)}</ul></nav></div>
  <div className="footer-info"><p>© 2026</p><ul className="socials">{[['github','https://github.com/family','GitHub'],['x','https://twitter.com/family','X (Twitter)'],['mail','mailto:support@family.co','Contact']].map(([kind,href,label])=><li key={kind}><Link href={href} aria-label={label}><SocialIcon kind={kind}/></Link></li>)}</ul></div>
</footer></div></main>}
