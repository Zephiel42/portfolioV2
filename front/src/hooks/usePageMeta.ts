import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { PAGE_META, SITE_URL } from "../seo";

function setMeta(selector: string, attr: string, value: string) {
    const el = document.querySelector(selector);
    if (el) el.setAttribute(attr, value);
}

/** Keep <title> / description in sync when a content route is opened directly. */
export function usePageMeta() {
    const { pathname } = useLocation();

    useEffect(() => {
        const meta = PAGE_META[pathname] ?? PAGE_META["/"];
        if (!meta) return;

        document.title = meta.title;
        setMeta('meta[name="description"]', "content", meta.description);
        setMeta('meta[property="og:title"]', "content", meta.title);
        setMeta('meta[property="og:description"]', "content", meta.description);
        setMeta('meta[name="twitter:title"]', "content", meta.title);
        setMeta('meta[name="twitter:description"]', "content", meta.description);

        let canonical = document.querySelector('link[rel="canonical"]');
        if (!canonical) {
            canonical = document.createElement("link");
            canonical.setAttribute("rel", "canonical");
            document.head.appendChild(canonical);
        }
        canonical.setAttribute(
            "href",
            `${SITE_URL}${pathname === "/" ? "/" : pathname}`,
        );
    }, [pathname]);
}
