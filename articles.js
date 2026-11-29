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

  // Generate the same slug used by the Cloudflare publisher.
  const slug = s => String(s || "article")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || "article";

  // Check whether an individual HTML article exists.
  async function hasHtmlPage(article) {
    const filename =
      `articles/${slug(article.slug || article.title)}.html`;

    if (pageCache.has(filename)) {
      return pageCache.get(filename);
    }

    try {
      const response = await fetch(filename, {
        method: "HEAD",
        cache: "no-store"
      });

      const exists = response.ok;
      pageCache.set(filename, exists);

      return exists;
    } catch (error) {
      console.error("Article page check failed:", error);
      pageCache.set(filename, false);
      return false;
    }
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

    // Check each article before deciding where its card should link.
    const resolvedRows = await Promise.all(
      rows.map(async a => {
        const articleSlug = slug(a.slug || a.title);

        const newPageExists = await hasHtmlPage(a);

        const url = newPageExists
          ? `articles/${articleSlug}.html`
          : `article.html?id=${encodeURIComponent(a.id)}`;

        return {
          ...a,
          articleUrl: url
        };
      })
    );

    // Prevent an older search request from replacing newer results.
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
