const capabilities = [
  ['Send & Receive', 'Flawless essentials. Easily send tokens and collectibles with the fewest taps, or share your wallet address by simply scanning a personalized QR code to receive new assets.'],
  ['Decentralized Swaps', 'Trade thousands of tokens with minimal fees, 24/7. Family ensures optimal prices from various exchanges so you can acquire the tokens you want, whenever you want them.'],
  ['Full NFT Support', 'Experience NFTs in their intended format with our full rich media support. Interact with everything, including video, audio, images, and interactive content. The best collectors manage their collections in Family.'],
  ['WalletConnect Enabled', 'Easily access decentralized apps with WalletConnect in Family. Simply pair your wallet with the built-in scanner, and enjoy seamless connectivity to a range of powerful applications across web3.'],
  ['Self-Custody', 'Family is committed to delivering robust security with flexibility to suit your preferences. The self-custodial wallet prioritizes your control, giving you direct access to your private keys and sensitive data at all times.'],
  ['Maximum Privacy', 'Explore web3 on your own terms, with no compromises on privacy or revealing more than you’re comfortable with. Family works with or without an email or phone number, letting you choose the experience that’s right for you.'],
];

export default function App() {
  return <main>
    <section className="wallet-capabilities" aria-label="Wallet capabilities">
      <div className="section-container">
        <div className="capabilities-grid">
          {capabilities.map(([title, description]) => <div className="capability" key={title}>
            <h5>{title}</h5>
            <p>{description}</p>
          </div>)}
        </div>
      </div>
    </section>
  </main>;
}
