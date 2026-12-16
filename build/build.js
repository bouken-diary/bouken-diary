// ビルドのメイン処理。
//   1. Airtableから公開記事を取得
//   2. 画像をダウンロードしてWebPに変換
//   3. トップ・記事・タグ・固定ページのHTMLを dist/ に書き出す
//   4. 検索用JSON・sitemap.xml・robots.txt などを書き出す
//
// 使い方
//   npm run build                                 Airtableから取得（環境変数が必要）
//   npm run build:sample                          fixtures/sample.json で確認
//   node build/build.js --fixture path/to.json    任意のサンプルで確認

const fs = require("fs/promises");
const path = require("path");

const config = require("../site.config");
const { fetchArticles, fetchGuides } = require("./airtable");
const { processArticleImages } = require("./images");
const { createBodyRenderer, bodyToPlainText, esc } = require("./render-body");
const { createTemplates } = require("./templates");

const ROOT = path.resolve(__dirname, "..");
// 手元のプレビュー（--drafts）のときは、本番用の dist/ ではなく preview/ に書き出す
const DRAFTS = process.argv.includes("--drafts");
const OUT_DIR = path.join(ROOT, DRAFTS ? "preview" : "dist");
const SRC_DIR = path.join(ROOT, "src");
const CACHE_DIR = path.join(ROOT, ".cache", "images");

// .env ファイル（手元のプレビュー用）があれば、その中の値を環境変数として読み込む。
// .env は .gitignore に入っているので、GitHubには上がらない。
function loadDotEnv() {
  const file = path.join(ROOT, ".env");
  let text;
  try {
    text = require("fs").readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--fixture") args.fixture = argv[++i];
  }
  if (!args.fixture && process.env.AIRTABLE_FIXTURE) args.fixture = process.env.AIRTABLE_FIXTURE;
  return args;
}

async function fileExists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

// icon.png から、Google検索などが使うサイズのアイコンを作る
//   favicon.ico（48px・サイトの一番上） / icon-48・96・192.png / apple-touch-icon.png（180px）
async function writeFavicons(iconFile) {
  const sharp = require("sharp");
  const sizes = { "icon-48.png": 48, "icon-96.png": 96, "icon-192.png": 192, "apple-touch-icon.png": 180 };
  for (const [name, size] of Object.entries(sizes)) {
    await sharp(iconFile).resize(size, size).png().toFile(path.join(OUT_DIR, "assets", name));
  }

  // favicon.ico は、中身がPNGのICO形式で作る（1枚・48px）
  const png = await sharp(iconFile).resize(48, 48).png().toBuffer();
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // 予約
  header.writeUInt16LE(1, 2); // 種類: アイコン
  header.writeUInt16LE(1, 4); // 画像の数
  header.writeUInt8(48, 6); // 幅
  header.writeUInt8(48, 7); // 高さ
  header.writeUInt8(0, 8); // 色数
  header.writeUInt8(0, 9); // 予約
  header.writeUInt16LE(1, 10); // カラープレーン
  header.writeUInt16LE(32, 12); // ビット数
  header.writeUInt32LE(png.length, 14); // データの大きさ
  header.writeUInt32LE(22, 18); // データの開始位置
  await fs.writeFile(path.join(OUT_DIR, "favicon.ico"), Buffer.concat([header, png]));
}

async function writePage(relPath, html) {
  const file = path.join(OUT_DIR, relPath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, html);
}

// "articles/day-001/" → "articles/day-001/index.html"
function toFilePath(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  return decoded.endsWith("/") ? `${decoded}index.html` : decoded;
}

// タグごとに記事をまとめ、site.config.js の tagOrder の順に並べる。
function groupTags(articles) {
  const map = new Map();
  for (const article of articles) {
    for (const tag of article.tags) {
      if (!map.has(tag)) map.set(tag, []);
      map.get(tag).push(article);
    }
  }
  const order = config.tagOrder || [];
  return [...map.entries()]
    .map(([name, list]) => ({ name, articles: list }))
    .sort((a, b) => {
      const ia = order.indexOf(a.name);
      const ib = order.indexOf(b.name);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      return b.articles.length - a.articles.length;
    });
}

function isoDay(raw) {
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

// 攻略記事をゲームごとにまとめる。site.config.js の guides に書いた順に並べる。
// ゲームの中は、カテゴリの順 → order（並び順）→ タイトルの順。
function groupGames(guides) {
  const conf = config.guides || {};
  const map = new Map();
  for (const g of guides) {
    if (!map.has(g.game)) map.set(g.game, { name: g.game, slug: g.gameSlug, guides: [] });
    map.get(g.game).guides.push(g);
  }
  const order = Object.keys(conf);
  const games = [...map.values()].sort((a, b) => {
    const ia = order.indexOf(a.name);
    const ib = order.indexOf(b.name);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
  for (const game of games) {
    const cats = (conf[game.name] && conf[game.name].categories) || [];
    const ci = (c) => (cats.indexOf(c) === -1 ? 999 : cats.indexOf(c));
    game.guides.sort(
      (a, b) =>
        ci(a.category) - ci(b.category) ||
        (a.order ?? 9999) - (b.order ?? 9999) ||
        a.title.localeCompare(b.title, "ja")
    );
  }
  return games;
}

// 記事をシリーズごとにまとめる（古い順のまま）。シリーズなしはキー "" に入る。
function groupSeries(articles) {
  const map = new Map();
  for (const article of articles) {
    const key = article.series || "";
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(article);
  }
  return map;
}

// シリーズページを作る対象を並べる。site.config.js に書いた順、その後は更新が新しい順。
function orderSeries(bySeries) {
  const order = Object.keys(config.series || {});
  const list = [...bySeries.entries()]
    .filter(([name]) => name)
    .map(([name, articles]) => ({ name, articles }));
  const latestTime = (s) => Date.parse(s.articles[s.articles.length - 1].publishedAt) || 0;
  return list.sort((a, b) => {
    const ia = order.indexOf(a.name);
    const ib = order.indexOf(b.name);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return latestTime(b) - latestTime(a);
  });
}

// src/pages/*.html を固定ページとして読み込む。<!-- title: ... --> をタイトルに、<!-- description: ... --> を説明文に使う（なければサイトの説明文）。
async function loadStaticPages() {
  const dir = path.join(SRC_DIR, "pages");
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".html"));
  const pages = [];
  for (const file of files) {
    const raw = await fs.readFile(path.join(dir, file), "utf8");
    const titleMatch = raw.match(/<!--\s*title:\s*(.+?)\s*-->/);
    const descMatch = raw.match(/<!--\s*description:\s*(.+?)\s*-->/);
    pages.push({
      slug: path.basename(file, ".html"),
      title: titleMatch ? titleMatch[1] : path.basename(file, ".html"),
      description: descMatch ? descMatch[1] : "",
      html: raw.replace(/<!--\s*(?:title|description):[\s\S]*?-->\s*/g, ""),
    });
  }
  return pages;
}

function sitemapXml(entries, templates) {
  const urls = entries
    .map(
      ({ path: p, lastmod }) =>
        `  <url><loc>${templates.absUrl(p)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// RSSフィード（feed.xml）。ブログ村などが新着記事を読みに来る。
// 日記と攻略を公開日の新しい順に並べ、新しい20件だけを載せる。
async function feedXml(items, templates) {
  const latest = [...items]
    .filter((item) => !Number.isNaN(Date.parse(item.publishedAt)))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 20);

  const entries = [];
  for (const item of latest) {
    const link = templates.absUrl(item.path);
    const image = item.image ? `${config.siteUrl}${item.image}` : "";
    let enclosure = "";
    if (image) {
      // enclosure には画像のファイルサイズ（バイト数）が必要
      const file = path.join(OUT_DIR, item.image.slice(config.basePath.length));
      const size = await fs.stat(file).then((st) => st.size).catch(() => 0);
      enclosure = `\n      <enclosure url="${esc(image)}" length="${size}" type="image/webp" />`;
    }
    entries.push(`    <item>
      <title>${esc(item.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(link)}</guid>
      <pubDate>${new Date(item.publishedAt).toUTCString()}</pubDate>
      <description>${esc(item.excerpt || "")}</description>${enclosure}
    </item>`);
  }

  const lastBuild = latest.length ? new Date(latest[0].publishedAt).toUTCString() : new Date().toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(config.siteName)}</title>
    <link>${esc(templates.absUrl(""))}</link>
    <description>${esc(config.description)}</description>
    <language>ja</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
    <atom:link href="${esc(templates.absUrl("feed.xml"))}" rel="self" type="application/rss+xml" />
${entries.join("\n")}
  </channel>
</rss>
`;
}

async function main() {
  const started = Date.now();
  const args = parseArgs(process.argv.slice(2));

  if (DRAFTS) {
    loadDotEnv();
    // プレビューでは、本物のいいね・コメント・アクセス解析・広告を動かさない
    config.blogApi = "";
    config.gaId = "";
    config.adsenseClient = "";
    config.siteUrl = "http://localhost:3000";
    config.basePath = "/";
    config.preview = true;
    console.log("▶ プレビューモード（非公開・予約中の記事も含めて preview/ に書き出します）");
  }
  // src/assets に ogp.png / icon.png があれば、リンク画像とアイコンに使う
  config.defaultOgImage = (await fileExists(path.join(SRC_DIR, "assets", "ogp.png"))) ? "assets/ogp.png" : "";
  config.iconImage = (await fileExists(path.join(SRC_DIR, "assets", "icon.png"))) ? "assets/icon.png" : "";
  const templates = createTemplates(config);
  const renderer = createBodyRenderer({ basePath: config.basePath });

  console.log("▶ 記事を取得しています");
  const rawArticles = await fetchArticles({
    fixture: args.fixture,
    seriesConfig: config.series || {},
    includeDrafts: DRAFTS,
  });
  console.log(`  公開記事: ${rawArticles.length}件`);

  console.log("▶ 攻略記事を取得しています");
  const rawGuides = await fetchGuides({
    fixture: args.fixture,
    guidesConfig: config.guides || {},
    includeDrafts: DRAFTS,
  });
  console.log(`  攻略記事: ${rawGuides.length}件`);
  config.hasGuides = rawGuides.length > 0;

  console.log("▶ 出力フォルダを準備しています");
  await fs.rm(OUT_DIR, { recursive: true, force: true });
  await fs.mkdir(OUT_DIR, { recursive: true });

  console.log("▶ 画像を処理しています");
  const { articles, imageCount } = await processArticleImages(rawArticles, {
    cacheDir: CACHE_DIR,
    outDir: OUT_DIR,
    publicPrefix: templates.url(),
  });
  const guideImages = await processArticleImages(rawGuides, {
    cacheDir: CACHE_DIR,
    outDir: OUT_DIR,
    publicPrefix: templates.url(),
  });
  const guides = guideImages.articles;
  console.log(`  画像: ${imageCount + guideImages.imageCount}枚`);

  // 攻略 ⇔ 日記の関連づけ（攻略の related_articles から、日記側にも逆向きのリンクを作る）
  const articleById = new Map(articles.map((a) => [a.id, a]));
  for (const a of articles) a.relatedGuides = [];
  for (const g of guides) {
    g.relatedArticles = g.relatedIds.map((id) => articleById.get(id)).filter(Boolean);
    g.relatedArticles.forEach((a) => a.relatedGuides.push(g));
  }

  // ほかのゲームの新しい日記（ゲームごとに最新の1本）。マイクラのドラクエMOD（dqm6・dqm7）は同じゲームとみなす。
  const family = (slug) => (/^dqm/.test(slug || "") ? "dqm" : slug || "");
  const seriesSlug = (name) => ((config.series || {})[name] || {}).slug || name || "";
  // 同じ日に公開した記事は、日目の大きいほうを新しいとみなす。
  const newer = (x, y) => new Date(x.publishedAt) - new Date(y.publishedAt) || (x.day || 0) - (y.day || 0);
  const latestByFamily = new Map();
  for (const a of articles) {
    if (!a.series) continue;
    const fam = family(seriesSlug(a.series));
    const cur = latestByFamily.get(fam);
    if (!cur || newer(a, cur) > 0) latestByFamily.set(fam, a);
  }
  const otherGamesFor = (fam) =>
    [...latestByFamily.entries()]
      .filter(([f]) => f !== fam)
      .map(([, a]) => a)
      .sort((x, y) => new Date(y.publishedAt) - new Date(x.publishedAt))
      .slice(0, 3);
  for (const a of articles) a.otherGames = otherGamesFor(family(seriesSlug(a.series)));
  for (const g of guides) g.otherGames = otherGamesFor(family(((config.guides || {})[g.game] || {}).slug));

  // 日記の最後に、そのゲームの攻略の一覧へのリンクを出す（シリーズの slug と攻略の slug が同じものをつなぐ）
  const guideGameBySlug = new Map(Object.entries(config.guides || {}).map(([name, g]) => [g.slug, name]));
  for (const a of articles) {
    const slug = seriesSlug(a.series);
    const game = guideGameBySlug.get(slug);
    const count = game ? guides.filter((g) => g.game === game).length : 0;
    a.guideHub = count ? { game, slug, count } : null;
  }

  console.log("▶ ページを書き出しています");
  const sitemap = [{ path: "", lastmod: "" }];

  // 前後リンクは同じシリーズの中でつなぐ（シリーズなしの記事どうしは、シリーズなしの中でつなぐ）
  const bySeries = groupSeries(articles);
  for (const list of bySeries.values()) {
    list.forEach((article, i) => {
      article.prev = list[i - 1] || null;
      article.next = list[i + 1] || null;
    });
  }

  for (const article of articles) {
    const { html, headings } = renderer.buildBodyHtml(article);
    article.renderedBody = html;
    article.headings = headings;
  }

  for (const article of articles) {
    const page = templates.articlePage({
      article,
      bodyHtml: article.renderedBody,
      tocHtml: renderer.buildTocHtml(article.headings),
      galleryHtml: renderer.buildGalleryHtml(article),
      prev: article.prev,
      next: article.next,
    });
    const urlPath = templates.articlePath(article);
    await writePage(toFilePath(urlPath), page);
    const lastmod = new Date(article.publishedAt);
    sitemap.push({ path: urlPath, lastmod: Number.isNaN(lastmod.getTime()) ? "" : lastmod.toISOString().slice(0, 10) });
  }

  // タグページ
  const tags = groupTags(articles);
  for (const tag of tags) {
    const urlPath = templates.tagPath(tag.name);
    // 検索に出さないページ（noindex）なので、sitemap には入れない
    await writePage(toFilePath(urlPath), templates.tagPage({ tag: tag.name, articles: tag.articles }));
  }

  // シリーズページ
  const seriesList = orderSeries(bySeries);
  for (const series of seriesList) {
    const urlPath = templates.seriesPath(series.name);
    await writePage(toFilePath(urlPath), templates.seriesPage(series));
    sitemap.push({ path: urlPath });
  }

  // 攻略ページ
  const games = groupGames(guides);
  for (const game of games) {
    const byCategory = new Map();
    game.guides.forEach((g) => {
      const key = g.category || "その他";
      if (!byCategory.has(key)) byCategory.set(key, []);
      byCategory.get(key).push(g);
    });
    for (const guide of game.guides) {
      const { html, headings } = renderer.buildBodyHtml(guide);
      const page = templates.guidePage({
        guide,
        bodyHtml: html,
        tocHtml: renderer.buildTocHtml(headings),
        galleryHtml: renderer.buildGalleryHtml(guide),
        sameCategory: byCategory.get(guide.category || "その他"),
        sameGame: game.guides,
      });
      const urlPath = templates.guidePath(guide);
      await writePage(toFilePath(urlPath), page);
      sitemap.push({ path: urlPath, lastmod: isoDay(guide.updatedAt) });
    }
    const gamePath = templates.gamePath(game.slug);
    await writePage(toFilePath(gamePath), templates.gamePage({ game }));
    sitemap.push({ path: gamePath });
  }
  if (games.length) {
    await writePage(toFilePath(templates.guideRootPath), templates.guideTopPage({ games }));
    sitemap.push({ path: templates.guideRootPath });
  }

  // ブログの一覧と、サイトのトップ
  await writePage(toFilePath(templates.blogPath), templates.blogIndexPage({ articles, tags, seriesList }));
  sitemap.push({ path: templates.blogPath });
  await writePage("index.html", templates.homePage({ articles, guides, games, seriesList }));

  // 固定ページ（about / privacy / contact）
  for (const page of await loadStaticPages()) {
    await writePage(`${page.slug}/index.html`, templates.staticPage(page));
    sitemap.push({ path: `${page.slug}/` });
  }

  await writePage("404.html", templates.notFoundPage());

  console.log("▶ 検索データ・サイト情報を書き出しています");

  // 検索用JSON（本文はマークアップを除いた素のテキスト）
  // （いいね・コメントのAPIも、このファイルで実在する記事かを確認している。攻略は slug に apiId を入れる）
  const searchIndex = [
    ...articles.map((a) => ({
      slug: a.slug,
      path: templates.articlePath(a),
      title: a.title,
      series: a.series,
      tags: a.tags,
      text: `${a.excerpt} ${bodyToPlainText(a.body)}`.trim(),
    })),
    ...guides.map((g) => ({
      slug: g.apiId,
      type: "guide",
      path: templates.guidePath(g),
      title: g.title,
      series: g.game,
      tags: g.category ? [g.category] : [],
      text: `${g.excerpt} ${bodyToPlainText(g.body)}`.trim(),
    })),
  ];
  await writePage("search-index.json", JSON.stringify(searchIndex));

  if (config.siteUrl.includes("example.com")) {
    console.warn("  ⚠ SITE_URL が未設定です。sitemap.xml と OGP のURLが example.com になっています");
  }
  await writePage("sitemap.xml", sitemapXml(sitemap, templates));
  await writePage(
    "feed.xml",
    await feedXml(
      [
        ...articles.map((a) => ({
          title: templates.labeledTitle(a),
          path: templates.articlePath(a),
          publishedAt: a.publishedAt,
          excerpt: a.excerpt,
          image: a.topImage ? a.topImage.src : a.gallery[0] && a.gallery[0].src,
        })),
        ...guides.map((g) => ({
          title: `${g.title}【${g.game}】`,
          path: templates.guidePath(g),
          publishedAt: g.publishedAt,
          excerpt: g.excerpt,
          image: g.topImage ? g.topImage.src : g.gallery[0] && g.gallery[0].src,
        })),
      ],
      templates
    )
  );
  await writePage("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${templates.absUrl("sitemap.xml")}\n`);

  if (config.adsenseClient) {
    const pub = config.adsenseClient.replace(/^ca-/, "");
    await writePage("ads.txt", `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n`);
  }
  if (config.customDomain) await writePage("CNAME", `${config.customDomain}\n`);
  await writePage(".nojekyll", ""); // GitHub PagesのJekyll処理を止める

  // CSS・JS
  await fs.cp(path.join(SRC_DIR, "assets"), path.join(OUT_DIR, "assets"), { recursive: true });

  // アイコンから、検索結果やスマホのホーム画面用のサイズを作る
  if (config.iconImage) await writeFavicons(path.join(SRC_DIR, "assets", "icon.png"));

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`✔ 完了（${seconds}秒）→ ${DRAFTS ? "preview/" : "dist/"}`);
  if (DRAFTS) console.log("  ブラウザで http://localhost:3000 を開いて確認できます（止めるときは Control＋C）");
}

main().catch((error) => {
  console.error("✖ ビルドに失敗しました");
  console.error(error);
  process.exit(1);
});
