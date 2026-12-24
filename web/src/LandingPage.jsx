import { useEffect } from "react";
import NavigationAndWalletHero from "./sections/navigation-and-wallet-hero/App.jsx";
import "./sections/navigation-and-wallet-hero/style.css";
import ExploreEthereum from "./sections/explore-ethereum/App.jsx";
import "./sections/explore-ethereum/style.css";
import SendReceiveAndSwap from "./sections/send-receive-and-swap/App.jsx";
import "./sections/send-receive-and-swap/style.css";
import WalletCapabilities from "./sections/wallet-capabilities/App.jsx";
import "./sections/wallet-capabilities/style.css";
import NftExperience from "./sections/nft-experience/App.jsx";
import "./sections/nft-experience/style.css";
import WatchWallets from "./sections/watch-wallets/App.jsx";
import "./sections/watch-wallets/style.css";
import UnderstandWalletActivity from "./sections/understand-wallet-activity/App.jsx";
import "./sections/understand-wallet-activity/style.css";
import WalletSecurity from "./sections/wallet-security/App.jsx";
import "./sections/wallet-security/style.css";
import OnboardingAndWallet from "./sections/onboarding-and-wallet/App.jsx";
import "./sections/onboarding-and-wallet/style.css";
import LatestFromFamily from "./sections/latest-from-family/App.jsx";
import "./sections/latest-from-family/style.css";
import DetailsAndRealTime from "./sections/details-and-real-time/App.jsx";
import "./sections/details-and-real-time/style.css";
import ProtectYourAssets from "./sections/protect-your-assets/App.jsx";
import "./sections/protect-your-assets/style.css";
import OrganiseYourWallet from "./sections/organise-your-wallet/App.jsx";
import "./sections/organise-your-wallet/style.css";
import SeeEverythingClearly from "./sections/see-everything-clearly/App.jsx";
import "./sections/see-everything-clearly/style.css";
import FriendsOfFamily from "./sections/friends-of-family/App.jsx";
import "./sections/friends-of-family/style.css";
import FrequentlyAskedQuestions from "./sections/frequently-asked-questions/App.jsx";
import "./sections/frequently-asked-questions/style.css";
import ExploreFamilyDownloadCall from "./sections/explore-family-download-call/App.jsx";
import "./sections/explore-family-download-call/style.css";
import Footer from "./sections/footer/App.jsx";
import "./sections/footer/style.css";
import "./landing.css";

export default function LandingPage() {
  useEffect(() => {
    const prev = document.title;
    document.title = "ULTRON · Every football club has a price";
    return () => { document.title = prev; };
  }, []);
  return (
    <>
      <div className="navigation-and-wallet-hero-root"><NavigationAndWalletHero /></div>
      <div className="explore-ethereum-root"><ExploreEthereum /></div>
      <div className="send-receive-and-swap-root"><SendReceiveAndSwap /></div>
      <div className="wallet-capabilities-root"><WalletCapabilities /></div>
      <div className="nft-experience-root"><NftExperience /></div>
      <div className="watch-wallets-root"><WatchWallets /></div>
      <div className="understand-wallet-activity-root"><UnderstandWalletActivity /></div>
      <div className="wallet-security-root"><WalletSecurity /></div>
      <div className="onboarding-and-wallet-root"><OnboardingAndWallet /></div>
      <div className="latest-from-family-root"><LatestFromFamily /></div>
      <div className="details-and-real-time-root"><DetailsAndRealTime /></div>
      <div className="protect-your-assets-root"><ProtectYourAssets /></div>
      <div className="organise-your-wallet-root"><OrganiseYourWallet /></div>
      <div className="see-everything-clearly-root"><SeeEverythingClearly /></div>
      <div className="friends-of-family-root"><FriendsOfFamily /></div>
      <div className="frequently-asked-questions-root"><FrequentlyAskedQuestions /></div>
      <div className="explore-family-download-call-root"><ExploreFamilyDownloadCall /></div>
      <div className="footer-root"><Footer /></div>
    </>
  );
}
