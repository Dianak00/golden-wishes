import React from "react";
import { useEffect } from "react";
import { ArrowLeft, Download, Heart, Check, Gift } from "lucide-react";

export default function CardPage({ card, onBack, onDownload, onBuy }) {
  const isPremium = card.type === "premium";

  useEffect(() => {
    if (!card || card.type !== "premium") return;
    const hasConsent =
      localStorage.getItem("gw_analytics_consent") === "accepted";

    if (!hasConsent || typeof window.gtag !== "function") {
      return;
    }

    window.gtag("event", "view_premium_card", {
      card_id: card.id,
      card_title: card.title,
      collection: card.collection,
    });
  }, [card?.id]);

  if (!card) return null;

  return (
    <div className="detail-page">
      <div className="shell">
        <button className="detail-back" onClick={onBack}>
          <ArrowLeft size={18} />
          Back to all cards
        </button>

        <div className="detail-layout">
          <div className="detail-media">
            {isPremium && card.preview ? (
              <video
                src={card.preview}
                poster={card.img}
                controls
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
              />
            ) : card.format === "MP4" && !isPremium ? (
              <video
                src={card.file}
                poster={card.img}
                controls
                autoPlay
                loop
                playsInline
              />
            ) : (
              <img src={card.img} alt={card.title} />
            )}
          </div>

          <div className="detail-content">
            <div className="smallcap">
              {isPremium
                ? "PREMIUM DIGITAL GREETING"
                : card.ready
                  ? "FREE DIGITAL GREETING"
                  : "COMING SOON"}
            </div>

            <h1>{card.title}</h1>

            <p className="detail-category">
              {card.audience} · {card.category}
            </p>

            <p className="detail-description">{card.description}</p>

            <div className="detail-benefits">
              <span>
                <Check size={17} /> Digital greeting
              </span>
              <span>
                <Check size={17} /> Easy to share
              </span>
              <span>
                <Heart size={17} /> Made with love
              </span>
            </div>

            {isPremium ? (
              card.purchaseUrl ? (
                <a
                  href={card.purchaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="goldbutton"
                >
                  <Gift size={18} />
                  {card.collection === "luxury-birthday"
                    ? "Buy Full Collection — $4.99"
                    : `Buy This Greeting — $${card.price?.toFixed(2) ?? "1.49"}`}
                </a>
              ) : (
                <p className="coming">This premium greeting is coming soon!</p>
              )
            ) : card.ready ? (
              <button className="goldbutton" onClick={() => onDownload(card)}>
                <Download size={18} />
                Download free {card.format}
              </button>
            ) : (
              <p className="coming">This greeting is coming soon!</p>
            )}

            <p className="detail-sharing">
              Share this beautiful greeting with someone special on WhatsApp,
              Messenger, or social media.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
