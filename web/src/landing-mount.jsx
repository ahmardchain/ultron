import { createRoot } from "react-dom/client";
import LandingPage from "./LandingPage.jsx";

let root = null;

// Returns true when the landing page owns the screen (route "/" or "#/").
export function syncLanding(isLanding) {
  const el = document.getElementById("landing-root");
  document.body.classList.toggle("is-landing", isLanding);
  if (isLanding) {
    if (!root) root = createRoot(el);
    root.render(<LandingPage />);
    el.hidden = false;
  } else if (root) {
    root.unmount();
    root = null;
    el.innerHTML = "";
  }
  return isLanding;
}
