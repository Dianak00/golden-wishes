import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { renderCardSEO } from "./render-card-seo.jsx";
import { cards } from "../src/cards.js";

const base = "/golden-wishes/";
const site = "https://dianak00.github.io";
const siteUrl = `${site}${base}`;

const template = readFileSync("dist/index.html", "utf8");

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const urls = [siteUrl];

for (const card of cards) {
  const url = `${siteUrl}card/${card.id}/`;
  const imageUrl = `${site}${card.img}`;

  const title = `${card.title} | Golden Wishes`;

  const metadata = `
    <meta name="description" content="${escapeHtml(card.description)}" />
    <link rel="canonical" href="${url}" />

    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(card.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${imageUrl}" />
    <meta property="og:site_name" content="Golden Wishes" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(card.description)}" />
    <meta name="twitter:image" content="${imageUrl}" />
  `;

  const seoContent = renderCardSEO(card, imageUrl, siteUrl);

  const html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta\s+name=["']description["'][^>]*>/gi, "")
    .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, "")
    .replace("</head>", `${metadata}\n</head>`)
    .replace('<div id="root"></div>', `<div id="root">${seoContent}</div>`);

  const directory = join("dist", "card", card.id);

  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "index.html"), html);

  urls.push(url);
}

/* Generate Privacy Policy page */

const privacyUrl = `${siteUrl}privacy-policy/`;

const privacyTitle = "Privacy Policy | Golden Wishes";

const privacyDescription =
  "Read the Golden Wishes Privacy Policy to learn about cookies, Google Analytics, and how we protect your privacy.";

const privacyMetadata = `
  <meta name="description" content="${escapeHtml(privacyDescription)}" />
  <link rel="canonical" href="${privacyUrl}" />

  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(privacyTitle)}" />
  <meta property="og:description" content="${escapeHtml(privacyDescription)}" />
  <meta property="og:url" content="${privacyUrl}" />
  <meta property="og:site_name" content="Golden Wishes" />
`;

const privacyHtml = template
  .replace(
    /<title>[\s\S]*?<\/title>/,
    `<title>${escapeHtml(privacyTitle)}</title>`,
  )
  .replace(/<meta\s+name=["']description["'][^>]*>/gi, "")
  .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, "")
  .replace("</head>", `${privacyMetadata}\n</head>`);

const privacyDirectory = join("dist", "privacy-policy");

mkdirSync(privacyDirectory, { recursive: true });

writeFileSync(join(privacyDirectory, "index.html"), privacyHtml);

urls.push(privacyUrl);

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${escapeHtml(url)}</loc></url>`).join("\n")}
</urlset>`;

writeFileSync("dist/sitemap.xml", sitemap);

console.log(`Generated ${cards.length} SEO pages and sitemap.xml`);
