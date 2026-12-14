import React from "react";

export default function CardSEO({ card, imageUrl, siteUrl }) {
  return (
    <main className="seo-static-content">
      <article>
        <h1>{card.title}</h1>

        <p>{card.description}</p>

        <img
          src={imageUrl}
          alt={card.title}
          width="400"
          height="500"
        />

        <p>
          Discover this animated birthday greeting on Golden Wishes.
          Download it and share a beautiful moment with someone special.
        </p>

        <a href={imageUrl} download>
          Download animated greeting
        </a>

        <p>
          <a href={siteUrl}>
            Explore more greeting cards
          </a>
        </p>
      </article>
    </main>
  );
}
