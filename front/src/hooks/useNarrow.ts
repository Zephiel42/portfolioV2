import { useEffect, useState } from "react";

export function useNarrow(query = "(max-width: 720px)") {
    const [narrow, setNarrow] = useState(
        () => typeof window !== "undefined" && window.matchMedia(query).matches,
    );

    useEffect(() => {
        const mq = window.matchMedia(query);
        const onChange = () => setNarrow(mq.matches);
        onChange();
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, [query]);

    return narrow;
}
