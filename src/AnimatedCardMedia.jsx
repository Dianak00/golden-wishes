import React, { useEffect, useRef, useState } from 'react';
import { galleryImage, galleryVideo } from './galleryMedia.js';

export default function AnimatedCardMedia({ card, paused = false }) {
  const host = useRef(null);
  const video = useRef(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const source = galleryVideo(card);
  useEffect(() => { setFailed(false); setPlaying(false); }, [source]);
  useEffect(() => {
    if (!source || !host.current || !('IntersectionObserver' in window)) return;
    const el = host.current;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting && entry.intersectionRatio >= 0.2);
    }, { threshold: [0, 0.2] });
    observer.observe(el);
    return () => observer.disconnect();
  }, [source]);
  const enabled = Boolean(source && visible && !paused && !failed);
  useEffect(() => {
    const el = video.current;
    if (!enabled || !el) return;
    const sync = () => {
      if (document.hidden) { el.pause(); return; }
      el.muted = true;
      el.play()?.catch(() => {});
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { document.removeEventListener('visibilitychange', sync); el.pause(); };
  }, [enabled, source]);

  return (
    <div className="gallery-media" ref={host}>
      <img src={galleryImage(card)} alt={card.title} loading="lazy" />
      {enabled && (
        <video key={source} ref={video} src={source} poster={card.img}
          className={playing ? 'gallery-video is-playing' : 'gallery-video'}
          muted autoPlay loop playsInline preload="none" aria-hidden="true"
          onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onError={() => { setFailed(true); setPlaying(false); }} />
      )}
    </div>
  );
}
