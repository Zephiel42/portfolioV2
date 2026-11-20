import { lazy, Suspense } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { hasWelcomed } from "../world/react/welcomeGate";
import { likelyCube } from "../cards/viewMode";

const Home = lazy(() => {
    // A cube visit fetches the 3D chunk (three.js) in parallel with Home instead of after it;
    // a card-mode visit (remembered choice, ?mode=cards, or no WebGL) never downloads it.
    if (likelyCube(window.location.search)) import("../world/react/WorldCanvas").catch(() => {});
    return import("./Home");
});

const fallback = (
    <div style={{ position: "fixed", inset: 0, background: "#060612" }} aria-busy="true" />
);

export default function HomeGate() {
    const { search } = useLocation();
    // The query (?mode=cards, ?section=...) survives the first-visit detour through /welcome.
    if (!hasWelcomed()) return <Navigate to={{ pathname: "/welcome", search }} replace />;
    return (
        <Suspense fallback={fallback}>
            <Home />
        </Suspense>
    );
}
