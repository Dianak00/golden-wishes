// Only existing public previews may be played in the gallery.
export function galleryVideo(card) {
  if (!card || !card.ready) return null;
  if (card.preview && (card.previewMime === 'video/mp4' ||
      (!card.previewMime && /\.mp4(?:[?#]|$)/i.test(card.preview)))) return card.preview;
  // Static free MP4s are public downloads; never use a premium or signed product file.
  if (!card.dynamic && card.type === 'free' && card.format === 'MP4' &&
      typeof card.file === 'string' && /\.mp4(?:[?#]|$)/i.test(card.file)) return card.file;
  return null;
}
export function galleryImage(card) {
  return card.ready && card.previewMime === 'image/gif' && card.preview ? card.preview : card.img;
}
