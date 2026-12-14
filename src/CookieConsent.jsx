import React, { useState } from "react";

const CONSENT_KEY = "gw_analytics_consent";

export default function CookieConsent() {
  const [choice, setChoice] = useState(() => localStorage.getItem(CONSENT_KEY));

  const saveConsent = (accepted) => {
  const value = accepted ? "accepted" : "rejected";

  // Save the user's choice first
  localStorage.setItem(CONSENT_KEY, value);

  if (accepted) {
    setChoice(value);
    window.loadGoogleAnalytics?.();
    return;
  }

  // Stop the current GA session immediately
  if (typeof window.gtag === "function") {
    window.gtag("consent", "update", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }

  // Reload without loading Google Analytics again
  window.location.reload();
};

  return (
    <>
      {!choice && (
        <div
          className="cookie-banner"
          role="region"
          aria-label="Cookie preferences"
        >
          <div>
            <h3>Your Privacy Matters</h3>
            <p>
              We use optional analytics cookies to understand how visitors use
              Golden Wishes and improve our website. You can accept or reject
              analytics cookies.
            </p>
          </div>

          <div className="cookie-actions">
            <button onClick={() => saveConsent(false)}>Reject Analytics</button>

            <button className="cookie-accept" onClick={() => saveConsent(true)}>
              Accept Analytics
            </button>
          </div>
        </div>
      )}

      {choice && (
        <button className="cookie-settings" onClick={() => setChoice(null)}>
          Cookie Settings
        </button>
      )}
    </>
  );
}
