/* شعار زهلة: زهرة بأربع بتلات ولمعة ذهبية داخل مربع أخضر. نفس الألوان المعتمدة (أخضر #0E5A3F وذهبي #D9AE45). */
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="28" fill="#0E5A3F"/><g transform="translate(58 66)"><ellipse rx="11" ry="25" fill="#fff"/><ellipse rx="11" ry="25" fill="#fff" transform="rotate(90)"/><ellipse rx="9" ry="20" fill="#E6F0E8" transform="rotate(45)"/><ellipse rx="9" ry="20" fill="#E6F0E8" transform="rotate(-45)"/><circle r="8" fill="#D9AE45"/></g><path d="M95 14l3.4 9.2L108 26.6l-9.6 3.4L95 39.2l-3.4-9.2-9.6-3.4 9.6-3.4z" fill="#D9AE45"/></svg>`;

export default function Logo({ size = 40, withName, name = "زهلة", sub = "ZAHLA AI" }) {
  const mark = <img src={`data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}`} alt={withName ? "" : `${name} ${sub}`} width={size} height={size} style={{ display: "block", borderRadius: size * 0.23, flexShrink: 0 }} />;
  if (!withName) return mark;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      {mark}
      <span style={{ lineHeight: 1.1 }}><span style={{ display: "block", fontWeight: 800, fontSize: size * 0.5, color: "var(--z-primary)" }}>{name}</span><span style={{ display: "block", fontWeight: 700, fontSize: size * 0.27, color: "var(--z-muted)", letterSpacing: 1.5 }}>{sub}</span></span>
    </span>
  );
}
