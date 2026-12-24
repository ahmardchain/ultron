import { useEffect, useRef } from 'react';
import illustration from './illustration.svg?raw';

// The source artwork remains editable SVG; motion is recreated locally.
function SecurityIllustration() {
  const ref = useRef(null);
  useEffect(() => {
    const nodes = [...ref.current.querySelectorAll('[style*="transform"]')];
    let frame;
    const start = performance.now();
    const origins = nodes.map(n => n.style.transformOrigin);
    function tick(now) {
      const t = (now - start) / 1000;
      const wave = phase => Math.cos((t - phase) * Math.PI / 2);
      nodes.forEach((n, i) => {
        n.style.transformOrigin = origins[i];
        if (i < 2) {
          const progress = ((t / 4.5 + i * 0.353) % 1);
          n.style.transform = `translateY(${-10 + 20 * progress}px) scale(${0.6 + 0.8 * progress})`;
          n.setAttribute('opacity', Math.min(1, Math.max(0, (1 - progress) * 3)));
          n.setAttribute('stroke-width', String(4 * (1-progress)));
          n.setAttribute('stroke-dashoffset', String(100*progress));
        } else {
          const phase = [0,0,0,0,0,0,0.16,0.32,2,0.16,-0.35][i];
          const w = wave(phase);
          const y = 1.5 + 3.5*w;
          const rotations = {2:2*w,3:-5*w,4:5*w,5:5*w,6:5*w,7:5*w,8:-4+6*w,9:4+6*w,10:2*w};
          n.style.transform = `${i===3 || i===4 ? '' : `translateY(${y}px)`} rotate(${rotations[i]}deg)`;
        }
      });
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div ref={ref} className="illustration" aria-hidden="true" dangerouslySetInnerHTML={{__html:illustration}} />;
}

const benefits = ['Self-Custody', 'Own Your Keys', 'No Name Required', 'No Lock-In', 'Fully Audited'];
export default function App() {
  return <main><section className="security-section" aria-labelledby="security-title">
    <div className="security-copy">
      <p className="eyebrow">Secure</p>
      <div className="description">
        <h1 id="security-title">Relentless protection. <span>Restful ease.</span></h1>
        <p>Family is fully self-custodial, meaning only you have access to your wallet and its private keys. We have no control over your crypto, nor do we want any.</p>
      </div>
      <ul>{benefits.map(benefit => <li key={benefit}><svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden="true"><path d="M1 6.76191L6.33333 12L17 1" stroke="currentColor" strokeWidth="2.25"/></svg><span>{benefit}</span></li>)}</ul>
    </div>
    <SecurityIllustration />
  </section></main>;
}
