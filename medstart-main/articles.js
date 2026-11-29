(() => {
  const list = document.getElementById("articleList");
  const search = document.getElementById("articleSearch");
  const status = document.getElementById("articleStatus");

  let items = [];
  let renderVersion = 0;

  const pageCache = new Map();

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);

  const slug = s => String(s || "article")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || "article";

  async function pageExists(path) {
    if (pageCache.has(path)) {
      return pageCache.get(path);
    }

    try {
      const response = await fetch(path, {
        method: "HEAD",
        cache: "no-store"
      });

      const exists = response.ok;
      pageCache.set(path, exists);
      return exists;
    } catch (error) {
      console.error("Article page check failed:", error);
      pageCache.set(path, false);
      return false;
    }
  }

  async function getArticleUrl(article) {
    const articleSlug = slug(article.slug || article.title);

    // 1. Check the new clean URL.
    const cleanUrl = `articles/${articleSlug}/`;

    if (await pageExists(cleanUrl)) {
      return cleanUrl;
    }

    // 2. Check the old .html URL.
    const oldUrl = `articles/${articleSlug}.html`;

    if (await pageExists(oldUrl)) {
      return oldUrl;
    }

    // 3. Fall back to the Firebase article viewer.
    return `article.html?id=${encodeURIComponent(article.id)}`;
  }

  async function render() {
    const version = ++renderVersion;
    const q = (search.value || "").trim().toLowerCase();

    const rows = items.filter(a =>
      [
        a.title,
        a.author,
        a.category,
        a.summary
      ].join(" ").toLowerCase().includes(q)
    );

    if (!rows.length) {
      list.innerHTML = `
        <div class="empty" style="grid-column:1/-1">
          <div>✦</div>
          <h3>${items.length
            ? "No matching articles"
            : "No published articles yet"}</h3>
          <p>${items.length
            ? "Try a different search."
            : "New articles will appear here after the editor publishes them."}</p>
        </div>`;
      return;
    }

    const resolvedRows = await Promise.all(
      rows.map(async a => ({
        ...a,
        articleUrl: await getArticleUrl(a)
      }))
    );

    if (version !== renderVersion) return;

    list.innerHTML = resolvedRows.map(a => {
      const img = a.imageUrl || a.thumbnail;

      return `
        <article class="specialty-card article-card">
          <a href="${esc(a.articleUrl)}"
             aria-label="Read ${esc(a.title)}">

            ${img
              ? `<img src="${esc(img)}" alt="" loading="lazy">`
              : `<div class="article-placeholder" aria-hidden="true">✚</div>`
            }

            <div class="card-body">

              <p class="eyebrow">
                ${esc(a.category || "MedStart Article")}
              </p>

              <h3>${esc(a.title || "Untitled article")}</h3>

              <p>${esc(a.summary || "")}</p>

              <p class="article-byline">
                By ${esc(a.author || "MedStart")}
                · <span>Read article →</span>
              </p>

            </div>
          </a>
        </article>
      `;
    }).join("");
  }

  search.addEventListener("input", render);

  if (!window.medstartDb) {
    list.innerHTML = `
      <div class="empty" style="grid-column:1/-1">
        <h3>Articles unavailable</h3>
        <p>Firebase did not initialize. Check the site configuration.</p>
      </div>`;
    return;
  }

  window.medstartDb
    .collection("articles")
    .where("published", "==", true)
    .get()

    .then(snap => {
      items = snap.docs
        .map(d => ({
          id: d.id,
          ...d.data()
        }))
        .sort((a, b) =>
          (b.publishedAt?.toMillis?.() || 0) -
          (a.publishedAt?.toMillis?.() || 0)
        );

      render();
    })

    .catch(e => {
      list.innerHTML = `
        <div class="empty" style="grid-column:1/-1">
          <h3>Articles could not load</h3>
          <p>Please try again later.</p>
        </div>`;

      status.textContent =
        "Article loading failed (" +
        (e.code || "unknown error") +
        "). Published articles must be readable in Firestore rules.";

      console.error(e);
    });

})();
