import { cleanText, cleanNumber, cleanFormat } from "./security/sanitize";

/*
 * مولد برومبت التصميم الإعلاني.
 * يرجع نصاً جاهزاً (string) يُرسل مباشرة إلى نموذج الصور.
 * كل نص يكتبه المستخدم يتم تنظيفه وقصّه قبل دخوله البرومبت.
 */

const STYLE_PRESETS = {
  professional:
    "clean corporate-premium look, balanced composition, soft studio lighting, neutral confident color palette",
  luxury:
    "luxury editorial look, deep rich tones with subtle gold or metallic accents, dramatic soft lighting, glossy reflections, generous negative space",
  modern:
    "modern contemporary look, bold geometric shapes, vibrant but controlled colors, crisp lighting, dynamic diagonal composition",
  minimal:
    "ultra-minimal look, lots of white space, one accent color, soft shadows, calm and elegant",
  bold:
    "high-impact retail look, saturated colors, strong contrast, energetic composition that grabs attention in a social feed",
  festive:
    "festive seasonal look with tasteful Gulf-region decorative motifs (lanterns, geometric Arabic patterns), warm golden lighting, never cluttered",
  emirati:
    "elegant Emirati-inspired look, subtle Arabic geometric patterns, sand and gold tones, refined and premium",
};

const BACKGROUND_PRESETS = {
  clean: "a clean seamless studio backdrop with a soft gradient and a natural contact shadow under the product",
  studio: "a professional photo studio set with a glossy surface, soft reflections and a subtle spotlight",
  gradient: "a smooth modern color gradient backdrop with soft glow behind the product",
  lifestyle: "a realistic lifestyle scene that fits the product category, shallow depth of field, product in sharp focus",
  outdoor: "a premium outdoor setting with natural light, softly blurred background, product in sharp focus",
  dark: "a dark moody backdrop with rim lighting that outlines the product edges",
  luxury: "a premium surface (marble or brushed metal) with elegant lighting and subtle reflections",
};

const FORMAT_RULES = {
  "1:1": {
    label: "square 1:1 feed post",
    safe: "Keep all text and the product at least 6% away from every edge.",
  },
  "4:5": {
    label: "portrait 4:5 feed post",
    safe: "The image will be cropped about 8% from the top and bottom. Keep ALL text, logos and the product inside the central 80% of the height and 6% away from the sides.",
  },
  "9:16": {
    label: "vertical 9:16 story / reel cover",
    safe: "The image will be cropped about 8% from the left and right. Keep ALL text, logos and the product inside the central 82% of the width. Keep the top 8% and bottom 12% free of text (platform UI overlays).",
  },
  "16:9": {
    label: "landscape 16:9 banner",
    safe: "Keep all text and the product at least 6% away from every edge. Place the product on one side and the copy on the other.",
  },
};

const TEMPLATE_HINTS = {
  center: "Product centered as the hero, headline above or below, clear visual hierarchy.",
  split: "Split layout: product on one side, copy block on the other.",
  offer: "Offer-led layout: large discount or price badge near the product, headline beside it.",
};

function pick(map, key, fallback) {
  const k = cleanText(key, 40).toLowerCase();
  if (!k) return fallback;
  return map[k] || `${k} (interpret this tastefully and professionally)`;
}

function formatPrice(price, currency) {
  const n = cleanNumber(price);
  if (n === null || n === 0) return null;
  const code = cleanText(currency || "AED", 6).toUpperCase();
  const label = code === "AED" ? "د.إ" : code;
  return `${Number.isInteger(n) ? n : n.toFixed(2)} ${label}`;
}

export function buildDesignPrompt({
  product,
  shop,
  mode,
  template = null,
  style = null,
  background = null,
  format,
  title = null,
  price = null,
  discount = null,
  cta = null,
  callToAction = null,
  customText = null,
  description = "",
}) {
  const fmt = cleanFormat(format);
  const rules = FORMAT_RULES[fmt];

  const productName = cleanText(product?.name, 80) || "the product";
  const brand = cleanText(product?.brand, 60);
  const category = cleanText(product?.category, 60);
  const shopName = cleanText(shop?.name, 60);

  const headline = cleanText(title, 80) || productName;
  const priceText = formatPrice(price ?? product?.price, product?.currency);
  const discountText = cleanText(discount, 40);
  const ctaText = cleanText(cta || callToAction, 30);
  const extraText = cleanText(customText, 200);
  const notes = cleanText(description, 300);

  const isPro = mode === "professional";
  const styleText = pick(STYLE_PRESETS, isPro ? style : "professional", STYLE_PRESETS.professional);
  const bgText = pick(BACKGROUND_PRESETS, isPro ? background : "clean", BACKGROUND_PRESETS.clean);
  const templateText =
    !isPro && template
      ? TEMPLATE_HINTS[cleanText(template, 30).toLowerCase()] || null
      : null;

  const contacts = [
    ["WhatsApp", shop?.whatsapp],
    ["Phone", shop?.phone],
    ["Instagram", shop?.instagram],
    ["Website", shop?.website],
  ]
    .map(([label, value]) => [label, cleanText(value, 60)])
    .filter(([, value]) => value)
    .slice(0, 2);

  const copy = [`Headline: "${headline}"`];
  if (priceText) copy.push(`Price badge: "${priceText}"`);
  if (discountText) copy.push(`Offer badge: "${discountText}"`);
  if (ctaText) copy.push(`Button: "${ctaText}"`);
  if (extraText) copy.push(`Supporting line: "${extraText}"`);
  if (shopName) copy.push(`Shop name (small, footer or corner): "${shopName}"`);
  contacts.forEach(([label, value]) => copy.push(`Contact (${label}), footer: "${value}"`));

  return [
    "You are a senior art director producing a premium, print-quality social-media advertisement for a small business in the Gulf region.",
    "",
    "PRODUCT REFERENCE (most important rule)",
    "The attached image is the real product photo. Reproduce this exact product: same shape, proportions, colors, materials, logo and any packaging text. Never redraw, restyle, duplicate, add parts to, or remove parts from the product. Treat it as a photograph to be placed in a new scene.",
    `Product: ${productName}${brand ? `, brand: ${brand}` : ""}${category ? `, category: ${category}` : ""}.`,
    "",
    `FORMAT: ${rules.label}. ${rules.safe}`,
    "",
    "CREATIVE DIRECTION",
    `- Style: ${styleText}.`,
    `- Scene: ${bgText}.`,
    templateText ? `- Layout: ${templateText}` : null,
    notes ? `- Extra direction from the shop owner: ${notes}` : null,
    "- Lighting: realistic studio lighting that matches the scene, natural contact shadows and reflections, crisp product edges, rich but natural color grading.",
    "- Hierarchy: product first, then headline, then price or offer badge, then button, then small footer. Generous margins, no clutter, at most three text sizes, strong contrast so every word is readable on a phone.",
    "",
    "TEXT TO RENDER (exact, verbatim)",
    "Render ONLY the following texts, spelled exactly as written. Arabic must be right-to-left with correct letter joining and no missing or extra letters. Numbers and currency exactly as written.",
    ...copy.map((line) => `- ${line}`),
    "",
    "STRICT PROHIBITIONS",
    "- No other text, words, slogans, fake brand names or lorem ipsum.",
    "- Do not invent specifications, prices, discounts, ratings, awards, certificates, QR codes or claims.",
    "- No watermarks, no stock-photo marks, no people or hands unless the scene clearly needs them.",
    "- Do not change the product's logo or packaging.",
  ]
    .filter((line) => line !== null)
    .join("\n");
}
