import Image from "next/image";
import type { CSSProperties } from "react";
import { LOGIN_COVERS } from "@/lib/login-covers";

/** Repeated lanes make the diagonal cover movement loop without a visible reset. */
export function LoginCoverWall({ placement = "login" }: { placement?: "login" | "wordmark" } = {}) {
  const isBanner = placement === "wordmark";
  return <div className="login-cover-backdrop" aria-hidden="true">
    <div className="login-cover-wall">
      {Array.from({ length: isBanner ? 6 : 10 }, (_, row) => <div className="login-cover-lane" key={row} style={{ "--cover-duration": `${150 + row % 3 * 18}s`, "--cover-delay": `${-row * 17}s` } as CSSProperties}>
        {Array.from({ length: 4 }, (_, repeat) => <div className="login-cover-group" key={repeat}>
          {LOGIN_COVERS.slice(row * 5, row * 5 + 5).map(cover => <Image className="login-cover" key={cover.src} src={cover.src} width={284} height={402} alt="" draggable={false} unoptimized loading={!isBanner && repeat === 0 ? "eager" : "lazy"} />)}
        </div>)}
      </div>)}
    </div>
  </div>;
}
