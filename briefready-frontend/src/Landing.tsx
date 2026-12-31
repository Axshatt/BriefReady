import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import FolderFloat from "./components/FolderFloat";

type Props = {
  onLogin: () => void;
  onSignup: () => void;
  onExplore: () => void;
};

export function Landing({ onLogin, onSignup, onExplore }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [folderRoot, setFolderRoot] = useState<HTMLElement | null>(null);
  const [pageReady, setPageReady] = useState(false);
  const [showPreloader, setShowPreloader] = useState(true);

  useEffect(() => {
    if (!pageReady) return;
    const timeout = window.setTimeout(() => setShowPreloader(false), 900);
    return () => window.clearTimeout(timeout);
  }, [pageReady]);

  useEffect(() => {
    const handleAction = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      if (event.data?.type !== "briefready-landing-action") return;
      if (event.data.action === "signup") onSignup();
      if (event.data.action === "login") onLogin();
      if (event.data.action === "workspace") onExplore();
    };
    window.addEventListener("message", handleAction);
    return () => window.removeEventListener("message", handleAction);
  }, [onLogin, onSignup, onExplore]);

  return <>
    <iframe
      ref={frame}
      title="BriefReady landing page"
      src="/stitch-landing.html"
      className="stitch-landing-frame"
      onLoad={() => {
        setFolderRoot(frame.current?.contentDocument?.getElementById("folderfloat-root") ?? null);
        setPageReady(true);
      }}
    />
    {showPreloader && (
      <div className={`landing-tile-preloader${pageReady ? " is-ready" : ""}`} role="status" aria-label="Loading BriefReady">
        <div className="landing-tile-grid" aria-hidden="true">
          {Array.from({ length: 25 }, (_, index) => <span key={index} style={{ animationDelay: `${(index % 5) * 90 + Math.floor(index / 5) * 90}ms` }} />)}
        </div>
        <div className="landing-tile-brand"><img src="/brand-icon.png" alt="" /><span>BriefReady</span></div>
      </div>
    )}
    {folderRoot && createPortal(
      <FolderFloat
        label="Checkout conflict"
        sublabel="BR303 · 4 checks"
        trigger="click"
        items={["Guest or login?", "Review lines 3–4", "Choose a checkout rule", "Verify the fix"]}
        folderColor="#3e3e45"
        frontColor="#55555e"
        paperColor="#c9c9d2"
        itemColor="#f2f2f5"
        itemTextColor="#0e0e10"
        labelColor="#f2f2f5"
        width={200}
        height={148}
        physics={false}
      />,
      folderRoot
    )}
  </>;
}
