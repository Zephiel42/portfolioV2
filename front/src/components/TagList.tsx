import type { CSSProperties } from "react";

interface Props {
    tags: string[];
    tagStyle: CSSProperties;
    style?: CSSProperties;
}

/** Chip row that stays visually identical but extracts as a real list. */
export default function TagList({ tags, tagStyle, style }: Props) {
    return (
        <ul
            style={{
                display: "flex",
                flexWrap: "wrap",
                listStyle: "none",
                margin: 0,
                padding: 0,
                ...style,
            }}
        >
            {tags.map((tag) => (
                <li key={tag} style={tagStyle}>
                    {tag}
                </li>
            ))}
        </ul>
    );
}
