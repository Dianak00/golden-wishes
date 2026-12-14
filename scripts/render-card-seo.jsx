import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CardSEO from "../src/CardSeo.jsx";

export function renderCardSEO(card, imageUrl, siteUrl) {
  return renderToStaticMarkup(
    <CardSEO
      card={card}
      imageUrl={imageUrl}
      siteUrl={siteUrl}
    />
  );
}
