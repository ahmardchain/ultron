const posts = [
  {
    slug: 'why-family-accounts',
    date: '13 May, 2025',
    title: 'The Crypto Wallet Problem – Why We Created Family Accounts',
    description: 'Traditional wallets rely on seed phrases and private keys, but this approach has fundamental flaws. Losing access to your bank account because you misplaced a single piece of information would be unthinkable—yet in crypto, this remains a common reality. Most users struggle with managing seed phrases and private keys, often resorting to insecure storage methods like screenshots or digital notes.'
  },
  {
    slug: 'family-accounts',
    date: '2 April, 2025',
    title: 'Making Family Simpler & Safer',
    description: "We're thrilled to announce a major upgrade to Family—designed to make onboarding and navigating Ethereum simpler and safer than ever. Born from our own need for seamless yet secure crypto experiences, these features offer the easiest path to getting onchain."
  }
];

export default function App() {
  return <main className="section-frame">
    <div className="container">
      <section className="latest" aria-labelledby="latest-title">
        <h1 id="latest-title">The latest from Family</h1>
        <ul className="posts">
          {posts.map(post => <li key={post.slug}>
            <article className="post">
              <a href={`https://family.co/blog/${post.slug}`}>
                <div className="post-content">
                  <div className="post-media">
                    <div className="image-container"><img src={`https://assets.21st.dev/42nd/studio/17ea4da7718178bf0430d298888b6928c63b2931f6ac4edddf53c83f6974bf35/media/${post.slug}.png`} alt={post.title} width="2160" height="1140" /></div>
                    <p className="date">Published {post.date}</p>
                  </div>
                  <div className="post-copy">
                    <h2>{post.title}</h2>
                    <p className="description">{post.description}</p>
                  </div>
                </div>
              </a>
            </article>
          </li>)}
        </ul>
      </section>
    </div>
  </main>;
}
