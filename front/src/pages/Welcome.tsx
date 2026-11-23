import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import SplashScreen from "../components/SplashScreen";
import LangButton from "../components/LangButton";
import { markWelcomed } from "../world/react/welcomeGate";
import { likelyCube } from "../cards/viewMode";

type IdleWindow = Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
};

export default function Welcome() {
    const navigate = useNavigate();
    // Query forwarded by HomeGate's redirect (?mode=cards, ?section=...): kept on the way back to "/".
    const { search } = useLocation();

    // Prefetch the Home chunk while the visitor reads the splash, and the 3D world (three.js) only
    // when the visit will start in the cube (not with ?mode=cards, a remembered card choice or no WebGL).
    useEffect(() => {
        const w = window as IdleWindow;
        const prefetch = () => {
            import("./Home").catch(() => {});
            if (likelyCube(search)) import("../world/react/WorldCanvas").catch(() => {});
        };
        if (w.requestIdleCallback) {
            const id = w.requestIdleCallback(prefetch, { timeout: 3000 });
            return () => w.cancelIdleCallback?.(id);
        }
        const id = window.setTimeout(prefetch, 1500);
        return () => window.clearTimeout(id);
    }, [search]);

    const onEnter = () => {
        markWelcomed();
        navigate({ pathname: "/", search });
    };

    return (
        <SplashScreen
            onEnter={onEnter}
            topRight={<LangButton menuSide="right" variant="icon" size={40} />}
        />
    );
}
