"use client";

export default function Stepper({ steps, current }) {
  return (
    <ol style={{ display: "flex", gap: 4, listStyle: "none", padding: 0, margin: "0 0 16px" }} aria-label="steps">
      {steps.map((s, i) => {
        const done = i < current, on = i === current;
        return (
          <li key={i} aria-current={on ? "step" : undefined} style={{ flex: 1, textAlign: "center", minWidth: 0 }}>
            <div style={{ height: 4, borderRadius: 4, background: done || on ? "var(--z-primary)" : "var(--z-line)", opacity: on ? 1 : done ? 0.55 : 1 }} />
            <div style={{ fontSize: 11, marginTop: 5, color: on ? "var(--z-primary)" : "var(--z-muted)", fontWeight: on ? 800 : 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s}</div>
          </li>
        );
      })}
    </ol>
  );
}
