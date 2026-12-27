import Dashboard from "./admin/Dashboard.jsx";
import React, { useState, useEffect, useMemo } from "react";
import CardPage from "./CardPage";
import LuxuryCollection from "./LuxuryCollection";
import AnimatedCardMedia from "./AnimatedCardMedia.jsx";
import { galleryVideo } from "./galleryMedia.js";
import { createRoot } from "react-dom/client";
import CookieConsent from "./CookieConsent";
import PrivacyPolicy from "./PrivacyPolicy";
import {
  Search,
  Heart,
  Menu,
  X,
  Play,
  Maximize2,
  Pause,
  Download,
  Gift,
  Cake,
  Sun,
  Moon,
  Flower2,
  Users,
  ArrowRight,
  Mail,
  Instagram,
  Sparkles,
  ChevronDown,
  Check,
  Copy,
} from "lucide-react";
import "./style.css";
import { cards as staticCards } from "./cards";
import { fetchPublishedCards, freshPublishedDownload } from "./publishedCards.js";
import { fetchGeneratedPremium } from "./generatedPremium.js";
import { YEAR_COLLECTION, availableCategories, matchesCategory, newestFirst, categoryLabel } from "./catalogView.js";
const categoryIcons = [
  { name: YEAR_COLLECTION, icon: Sparkles },
  { name: "New Year", icon: Sparkles },
  { name: "Christmas", icon: Sparkles },
  { name: "Birthday", icon: Cake },
  { name: "For Her", icon: Flower2 },
  { name: "For Him", icon: Users },
  { name: "Love", icon: Heart },
  { name: "Good Morning", icon: Sun },
  { name: "Good Night", icon: Moon },
  { name: "Thank You", icon: Gift },
];

function App() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [cardType, setCardType] = useState("all");
  const [selected, setSelected] = useState(null);
  const [pausePreviews, setPausePreviews] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPausePreviews(preference.matches);
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);
  const [publishedCards, setPublishedCards] = useState([]);
  useEffect(() => {
    if (import.meta.env.VITE_PRODUCT_REVIEW_MODE !== "enabled") return;
    let alive = true;
    const refresh = () => fetchPublishedCards().then(items => { if (alive) setPublishedCards(items); }).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 10 * 60 * 1000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  const [generatedPremium, setGeneratedPremium] = useState([]);
  useEffect(() => {
    let alive=true;
    fetchGeneratedPremium().then(items=>{if(alive)setGeneratedPremium(items)}).catch(()=>{});
    return ()=>{alive=false};
  }, []);
  const cards = useMemo(() => newestFirst([...generatedPremium, ...publishedCards, ...staticCards]), [generatedPremium, publishedCards]);
  const categoryNames = useMemo(() => availableCategories(cards), [cards]);
  const categories = categoryNames.map(name=>({name,icon:categoryIcons.find(c=>c.name===name)?.icon||Gift}));

  const [favs, setFavs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("gw_favorites") || "[]");
    } catch {
      return [];
    }
  });

  const [showFavorites, setShowFavorites] = useState(false);

  useEffect(() => {
    localStorage.setItem("gw_favorites", JSON.stringify(favs));
  }, [favs]);

  const [menu, setMenu] = useState(false);
  const [notice, setNotice] = useState("");
  const [isPrivacyPage, setIsPrivacyPage] = useState(
    () =>
      window.location.pathname.replace(/\/$/, "") ===
      `${import.meta.env.BASE_URL}privacy-policy`.replace(/\/$/, ""),
  );
  useEffect(() => {
    const handlePopState = () => {
      setIsPrivacyPage(
        window.location.pathname.replace(/\/$/, "") ===
          `${import.meta.env.BASE_URL}privacy-policy`.replace(/\/$/, ""),
      );
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);
  const getCardFromUrl = () => {
    const base = import.meta.env.BASE_URL;
    const path = window.location.pathname;

    if (!path.startsWith(`${base}card/`)) return null;

    const id = path.slice(`${base}card/`.length).replace(/\/$/, "");
    return cards.find((card) => card.id === id) || null;
  };
  const openCard = (card) => {
    if (card.dynamic) { setSelected(card); return; }
    const url = `${import.meta.env.BASE_URL}card/${card.id}/`;
    window.history.pushState({}, "", url);
    setActiveCard(card);
    window.scrollTo(0, 0);
  };

  const closeCard = () => {
    window.history.pushState({}, "", import.meta.env.BASE_URL);
    setActiveCard(null);
    window.scrollTo(0, 0);
  };

  const [activeCard, setActiveCard] = useState(getCardFromUrl);

  useEffect(() => {
    const handlePopState = () => {
      setActiveCard(getCardFromUrl());
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  const filtered = useMemo(
    () =>
      cards.filter(
        (c) =>
          (!showFavorites || favs.includes(c.id)) &&
          (cardType === "all" || (c.type ?? "free") === cardType) &&
          matchesCategory(c, category) &&
          `${c.title} ${c.description} ${c.audience} ${c.category} ${matchesCategory(c,YEAR_COLLECTION)?YEAR_COLLECTION:""}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [cards, category, search, cardType, showFavorites, favs],
  );

  const choose = (name) => {
    setCategory(name);
    setMenu(false);
    document.getElementById("explore")?.scrollIntoView({ behavior: "smooth" });
  };
  const toggle = (id) =>
    setFavs((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  const download = async (card) => {
    if (!card.ready || card.type === "premium") return;
    let url;
    try { url = card.dynamic ? await freshPublishedDownload(card) : card.file; }
    catch { setNotice("Download unavailable. Please refresh and try again."); setTimeout(() => setNotice(""), 4000); return; }
    const a = document.createElement("a");
    a.href = url;
    a.download = card.dynamic ? card.fileName : card.file.split("/").pop();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setNotice("Your download is starting. Enjoy sharing a little joy!");
    setTimeout(() => setNotice(""), 4000);
  };

  const buyCard = (card) => {
    if (!card.purchaseUrl) {
      setNotice("This premium card is coming soon!");
      setTimeout(() => setNotice(""), 3500);
      return;
    }

    window.open(card.purchaseUrl, "_blank", "noopener,noreferrer");
  };

  if (activeCard) {
    return (
      <CardPage card={activeCard} onBack={closeCard} onDownload={download} />
    );
  }

  if (isPrivacyPage) {
    return <PrivacyPolicy />;
  }

  return (
    <>
      <header className="header">
        <div className="shell nav">
          <a className="logo" href="#top">
            Golden Wishes<span>♡</span>
          </a>
          <nav className={menu ? "navlinks open" : "navlinks"}>
            <a href="#top" onClick={() => setMenu(false)}>
              Home
            </a>
            <button onClick={() => choose(YEAR_COLLECTION)}>2027 Greetings</button>
            <button onClick={() => choose("Birthday")}>Birthday</button>
            <button onClick={() => choose("For Her")}>For Her</button>
            <button onClick={() => choose("For Him")}>For Him</button>
            <a href="#how" onClick={() => setMenu(false)}>
              How it works
            </a>
          </nav>
          <div className="navright">
            <button
              aria-label={showFavorites ? "Show all cards" : "View saved cards"}
              aria-pressed={showFavorites}
              className={"iconbtn " + (showFavorites ? "saved" : "")}
              onClick={() => {
                setShowFavorites((prev) => !prev);
                setCategory("All");
                setCardType("all");
                setSearch("");

                document.getElementById("explore")?.scrollIntoView({
                  behavior: "smooth",
                });
              }}
            >
              <Heart size={19} fill={showFavorites ? "currentColor" : "none"} />
              {favs.length > 0 && <span className="count">{favs.length}</span>}
            </button>

            <button
              className="mobilemenu"
              onClick={() => setMenu(!menu)}
              aria-label="Toggle menu"
            >
              {menu ? <X /> : <Menu />}
            </button>
            <button className="goldbutton navcta" onClick={() => choose("All")}>
              Explore cards <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </header>
      <main id="top">
        <section className="hero">
          <div className="shell hero-inner">
            <div className="hero-copy">
              <div className="eyebrow">
                <Sparkles size={14} /> A LITTLE JOY, DELIVERED DIGITALLY
              </div>
              <h1>
                Beautiful digital greetings for <em>every moment.</em>
              </h1>
              <p>
                Free animated cards to celebrate birthdays, share love, and make
                someone smile — wherever they are.
              </p>
              <div className="searchbox">
                <Search size={19} />
                <input
                  aria-label="Search greeting cards"
                  placeholder="Search for a birthday card..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && choose("All")}
                />
                <button onClick={() => choose("All")}>
                  Search <ArrowRight size={15} />
                </button>
              </div>
              <div className="trending">
                Popular:{" "}
                {[YEAR_COLLECTION, "Birthday", "For Him", "For Her"].map((x) => (
                  <button key={x} onClick={() => choose(x)}>
                    {x}
                  </button>
                ))}
              </div>
            </div>
            <div className="hero-art">
              <img
                src={`${import.meta.env.BASE_URL}cards/gold-birthday.webp`}
                alt="Golden birthday cake and balloons"
              />
              <div className="hero-glow" />
              <div className="hero-sticker">
                Send a little <span>magic ✨</span>
              </div>
            </div>
          </div>
        </section>
        <section className="categoryband">
          <div className="shell categories">
            {categories.map(({ name, icon: Icon }) => (
              <button
                className={category === name ? "category active" : "category"}
                onClick={() => choose(name)}
                key={name}
              >
                <span className="cat-icon">
                  <Icon size={23} strokeWidth={1.65} />
                </span>
                <span>{name}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="shell featured" id="explore">
          <div className="section-head">
            <div>
              <div className="smallcap">MADE TO MAKE SOMEONE SMILE</div>

              <h2>
                {showFavorites ? "My Favorites" : "Find the perfect greeting"}
                <span className="gold-dot">.</span>
              </h2>

              <p>Thoughtful cards, beautiful details, and easy sharing.</p>
            </div>
            <button
              className="clear"
              onClick={() => {
                setCategory("All");
                setSearch("");
                setShowFavorites(false);
                setCardType("all");
              }}
            >
              View all cards <ArrowRight size={17} />
            </button>
          </div>
          <div className="filterbar">
            {["All", ...categoryNames].map((x) => (
              <button
                className={category === x ? "filter active" : "filter"}
                onClick={() => setCategory(x)}
                key={x}
              >
                {x}
              </button>
            ))}
          </div>
          <div className="filterbar">
            {[
              { label: "All Cards", value: "all" },
              { label: "Free Cards", value: "free" },
              { label: "Premium Cards", value: "premium" },
            ].map((item) => (
              <button
                key={item.value}
                className={cardType === item.value ? "filter active" : "filter"}
                onClick={() => setCardType(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="gallery-motion-bar">
            <button type="button" className="filter gallery-motion-toggle"
              onClick={() => setPausePreviews(p => !p)}>
              {pausePreviews ? <Play size={15} /> : <Pause size={15} />}
              {pausePreviews ? "Play video previews" : "Pause video previews"}
            </button>
          </div>
          <div className="cards">
            {filtered.length ? (
              filtered.map((c) => (
                <article className="card" key={c.id}>
                  <div className="card-media">
                    <AnimatedCardMedia card={c} paused={pausePreviews || Boolean(selected)} />
                    <button
                      className="play preview-expand"
                      aria-label={`Open full preview of ${c.title}`}
                      onClick={() => setSelected(c)}
                    >
                      <Maximize2 size={18} />
                    </button>
                    <span className="media-badge">
                      {c.type === "premium"
                        ? "PREMIUM"
                        : c.ready
                          ? `FREE ${c.format}`
                          : "COMING SOON"}
                    </span>
                  </div>
                  <div className="card-info">
                    <div>
                      <h3>
                        <button
                          type="button"
                          className="card-title-link"
                          onClick={() => openCard(c)}
                        >
                          {c.title}
                        </button>
                      </h3>

                      <p>
                        {c.audience} · {categoryLabel(c)}
                        {c.type === "premium" && Number.isFinite(c.price) && ` · ${new Intl.NumberFormat("en-US", {style:"currency",currency:c.currency || "USD"}).format(c.price)}`}
                      </p>
                    </div>
                    <button
                      aria-label="Save to favorites"
                      className={
                        "heart " + (favs.includes(c.id) ? "saved" : "")
                      }
                      onClick={() => toggle(c.id)}
                    >
                      <Heart
                        size={20}
                        fill={favs.includes(c.id) ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="empty">
                <div className="empty">
                  <Heart size={28} />

                  <h3>
                    {showFavorites
                      ? "No saved cards yet"
                      : "More wishes are on their way"}
                  </h3>

                  <p>
                    {showFavorites
                      ? "Tap the heart on any greeting card to save it here."
                      : "Try another category to discover more greetings!"}
                  </p>

                  <button
                    onClick={() => {
                      setShowFavorites(false);
                      setCategory("All");
                      setCardType("all");
                      setSearch("");
                    }}
                  >
                    View all cards
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
        <LuxuryCollection paused={pausePreviews || Boolean(selected)} />
        <section className="shell promo">
          <div className="promo-gift">🎁</div>
          <div>
            <div className="smallcap">SWEET MOMENTS, SIMPLE GESTURES</div>
            <h2>Make someone’s day brighter</h2>
            <p>
              A beautiful greeting is just a click away. Discover, download, and
              share the joy.
            </p>
          </div>
          <button className="goldbutton" onClick={() => choose("All")}>
            Explore free cards <ArrowRight size={17} />
          </button>
        </section>
        <section className="how shell" id="how">
          <div className="section-head center">
            <div>
              <div className="smallcap">SO EASY TO SHARE</div>
              <h2>A little joy in three steps</h2>
            </div>
          </div>
          <div className="steps">
            <div>
              <span>
                <Search />
              </span>
              <h3>01. Find your card</h3>
              <p>Browse our greetings and choose one that feels just right.</p>
            </div>
            <div>
              <span>
                <Download />
              </span>
              <h3>02. Download for free</h3>
              <p>Save the available greeting file directly to your device.</p>
            </div>
            <div>
              <span>
                <Heart />
              </span>
              <h3>03. Share the love</h3>
              <p>Send it on WhatsApp, Messenger, or your favorite app.</p>
            </div>
          </div>
        </section>
        <section className="newsletter">
          <div className="shell newsletter-inner">
            <Sparkles size={26} />
            <div>
              <h2>Little moments. Beautiful memories.</h2>
              <p>
                New free greeting cards are coming soon. Save this page and
                visit again!
              </p>
            </div>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(location.href);
                setNotice("Site link copied!");
                setTimeout(() => setNotice(""), 3500);
              }}
            >
              <Copy size={17} /> Copy website link
            </button>
          </div>
        </section>
      </main>
      <footer>
        <div className="shell footer">
          <div>
            <a href="#top" className="logo">
              Golden Wishes<span>♡</span>
            </a>
            <p>Thoughtful greetings, shared with love.</p>
          </div>
          <div>
            <strong>Explore</strong>
            <button onClick={() => choose("Birthday")}>Birthday cards</button>
            <button onClick={() => choose("For Her")}>For her</button>
            <button onClick={() => choose("For Him")}>For him</button>
          </div>
          <div>
            <strong>Information</strong>
            <a href="mailto:goldenwishesa@gmail.com">Contact Us</a>
            <a
              href={`${import.meta.env.BASE_URL}privacy-policy/`}
              onClick={(e) => {
                e.preventDefault();

                window.history.pushState(
                  {},
                  "",
                  `${import.meta.env.BASE_URL}privacy-policy/`,
                );

                setIsPrivacyPage(true);
                window.scrollTo(0, 0);
              }}
            >
              Privacy Policy
            </a>
            <span>For personal use only</span>
          </div>
        </div>
        <div className="shell copyright">
          © {new Date().getFullYear()} Golden Wishes · Made with care{" "}
          <span>Digital greetings for every occasion</span>
        </div>
      </footer>
      {selected && (
        <div className="overlay" onClick={() => setSelected(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="modalclose"
              onClick={() => setSelected(null)}
              aria-label="Close"
            >
              <X />
            </button>
            <div className="modal-media">
              {galleryVideo(selected) ? (
                <video
                  key={selected.id}
                  src={galleryVideo(selected)}
                  poster={selected.img}
                  controls
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                />
              ) : (
                <img src={selected.dynamic ? selected.preview || selected.img : selected.img} alt={selected.title} />
              )}
            </div>
            <div className="modal-content">
              <div className="smallcap">
                {selected.type === "premium"
                  ? "PREMIUM DIGITAL GREETING"
                  : selected.ready
                    ? "FREE DIGITAL GREETING"
                    : "COMING SOON"}
              </div>
              <h2>{selected.title}</h2>
              <p>{selected.description}</p>
              <div className="meta">
                <span>
                  <Check size={16} /> Digital file
                </span>
                <span>
                  <Check size={16} /> Easy to share
                </span>
              </div>
              {selected.type === "premium" ? (
                <button
                  className="goldbutton"
                  onClick={() => buyCard(selected)}
                >
                  <Gift size={18} />
                  {selected.purchaseUrl
                    ? `Buy Now – ${new Intl.NumberFormat("en", { style: "currency", currency: selected.currency || "USD" }).format(selected.price ?? 4.99)}`
                    : "Coming Soon"}
                </button>
              ) : selected.ready ? (
                <button
                  className="goldbutton"
                  onClick={() => download(selected)}
                >
                  <Download size={18} />
                  Download free {selected.format}
                </button>
              ) : (
                <p className="coming">
                  This design is a preview. The download will be added soon.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}


function Root() {
  const [hash, setHash] = useState(window.location.hash);

  useEffect(() => {
    const handleHashChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", handleHashChange);

    return () =>
      window.removeEventListener("hashchange", handleHashChange);
  }, []);

  if (hash === "#/admin") {
    return <Dashboard />;
  }

  return (
    <>
      <App />
      <CookieConsent />
    </>
  );
}

createRoot(document.getElementById("root")).render(<Root />);