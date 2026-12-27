
import React from "react";
import { cards } from "./cards";
import AnimatedCardMedia from "./AnimatedCardMedia.jsx";

export default function LuxuryCollection({ paused = false }) {
  const collectionCards = cards.filter(
    (card) => card.collection === "luxury-birthday"
  );

  const purchaseUrl = "https://dseller.gumroad.com/l/rioabk";

  return (
    <section className="luxury-collection" id="luxury-birthday">
      <p className="luxury-label">GOLDEN WISHES PREMIUM</p>

      <h2>Luxury Birthday Collection</h2>

      <p className="luxury-description">
        Discover 7 elegant animated birthday greetings,
        designed to make every celebration unforgettable.
        Get the complete collection and share beautiful
        birthday wishes with your loved ones.
      </p>

      <p className="luxury-progress">
        {collectionCards.length} Premium Animated Greeting Cards
      </p>

      <div className="luxury-grid">
        {collectionCards.map((card) => (
          <article className="luxury-card" key={card.id}>
            <AnimatedCardMedia card={card} paused={paused} />
            <h3>{card.title}</h3>
            <span>Premium Animated Greeting</span>
          </article>
        ))}
      </div>

      <div className="luxury-purchase">
        <p className="luxury-price">
          Complete Collection — $4.99
        </p>

        <p className="luxury-includes">
          7 Animated MP4 Cards • Instant Digital Download
        </p>

        <a
          href={purchaseUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="luxury-buy-btn"
        >
          Buy Full Collection — $4.99
        </a>
      </div>
    </section>
  );
}
