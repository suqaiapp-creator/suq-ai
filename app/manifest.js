export default function manifest() {
  return {
    name: "زهلة | ZAHLA AI",
    short_name: "زهلة",
    description: "من منتجك إلى إعلانك",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F4F7F2",
    theme_color: "#0E5A3F",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
}
