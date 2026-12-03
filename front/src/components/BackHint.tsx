import { useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLang } from "../context/LangContext";

/** What a page shown in Home's embedded panel posts to its parent to close that panel. */
export const CLOSE_PANEL_MESSAGE = "portfolio:close-panel";

/** True when this page is inside the portfolio's own panel (a same-origin iframe). */
function inPanel(): boolean {
    try {
        return window.parent !== window && window.parent.location.origin === window.location.origin;
    } catch {
        return false; // a cross-origin parent: not our panel
    }
}

/**
 * The "← back to the portfolio" line at the bottom of every content page.
 * Inside the panel it closes the panel; on a page opened on its own (a shared link) it goes to the home page.
 */
export default function BackHint({ children, style }: { children: ReactNode; style?: CSSProperties }) {
    const { lang } = useLang();
    // The prerendered HTML and the first client render keep the panel wording, so hydration matches;
    // a page opened on its own switches to "back to the portfolio" once mounted.
    const [standalone, setStandalone] = useState(false);
    useEffect(() => setStandalone(!inPanel()), []);

    const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
        if (!inPanel()) return; // a plain link to the home page
        e.preventDefault();
        window.parent.postMessage({ type: CLOSE_PANEL_MESSAGE }, window.location.origin);
    };

    return (
        <p style={style}>
            <Link to="/" onClick={onClick} style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 3 }}>
                {standalone ? (lang === "fr" ? "← Retour au portfolio" : "← Back to the portfolio") : children}
            </Link>
        </p>
    );
}
