import ethereum from './assets/row-0.svg?raw';
import usdc from './assets/row-1.svg?raw';

// The source is an automatic illustration, with no wallet controls.
function WalletIllustration() {
  return <div className="panel" aria-label="Animated demonstration of starring wallet assets">
    <div className="wallet" aria-hidden="true">
      <div className="asset ethereum" dangerouslySetInnerHTML={{__html: ethereum}} />
      <div className="asset usdc" dangerouslySetInnerHTML={{__html: usdc}} />
    </div>
  </div>;
}
export default function App() {
  return <main className="section-layout">
    <section id="wallet-section" aria-labelledby="wallet-heading">
      <WalletIllustration />
      <div className="copy">
        <h1 id="wallet-heading">Organise Your Wallet</h1>
        <p>Take full control over your wallet with powerful organization across all assets. Rearrange your tokens and collectibles, star your favorites, or move things to the trash when you want to do some spring-cleaning.</p>
      </div>
    </section>
  </main>;
}
