// Pure preparation: never reads Storage, transmits data or publishes anything.
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const cut = (value, max) => Array.from(value).slice(0, max).join('');
export function prepareMarketing(product = {}) {
 const title = clean(product.title);
 const description = clean(product.description);
 const keywords = Array.isArray(product.keywords) ? [...new Set(product.keywords.map(clean).filter(Boolean))] : [];
 const pinTitle = cut(clean(product.seo_title) || title, 100);
 const pinDescription = cut([clean(product.seo_description) || description, keywords.join(', ')].filter(Boolean).join('\n\n'), 500);
 const price = product.price != null && product.price !== '' && Number.isFinite(Number(product.price)) && Number(product.price) >= 0 ? String(product.price) : '';
 const currency = clean(product.currency);
 return {
  pinterest: {title: pinTitle, description: pinDescription},
  gumroad: {title, description, price, currency, keywords: keywords.join(', ')},
 };
}
