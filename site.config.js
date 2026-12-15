// サイト全体の設定。秘密ではない値はここに書き、環境変数で上書きもできる。
// APIトークンなどの秘密の値は、ここではなく GitHub の Secrets に入れる。
module.exports = {
  // ブログ名・説明（<title> や OGP、トップページに使う）
  siteName: process.env.SITE_NAME || "ぼうけん日記",
  description:
    process.env.SITE_DESCRIPTION ||
    "マイクラのドラクエMOD「DQMVII（DQM7）」「DQMVI（DQM6）」の攻略とプレイ日記を中心に、ゼルダの伝説 時のオカリナとポケモンチャンピオンズの日記ものせているゲームブログです。実際に遊んでつまずいたところを、画像つきでまとめています。",

  // トップページの見出し（h1）と、ブラウザのタブ・検索結果に出るタイトル
  homeHeading: "ドラクエMODの攻略と、ゲームのプレイ日記",
  homeTitle: "ぼうけん日記｜ドラクエMOD（DQMVII・DQMVI）の攻略とゲームのプレイ日記",

  // 公開URL（末尾スラッシュなし）。sitemap.xml や OGP の絶対URLに使う。
  siteUrl: (process.env.SITE_URL || "https://example.com").replace(/\/+$/, ""),

  // サイトを置くパス。独自ドメインなら "/"。
  // 独自ドメインなしで https://ユーザー名.github.io/リポジトリ名/ に置くなら "/リポジトリ名/"。
  basePath: process.env.BASE_PATH || "/",

  // 独自ドメイン（設定すると dist/CNAME を書き出す）。例: "dqm6-diary.com"
  customDomain: process.env.CUSTOM_DOMAIN || "",

  // Googleアナリティクス測定ID（例: "G-XXXXXXX"）。空なら読み込まない。
  gaId: process.env.GA_ID || "",

  // AdSenseのクライアントID（例: "ca-pub-1234567890"）。空なら読み込まない。
  // 設定すると自動広告のタグと ads.txt を出力する。
  adsenseClient: process.env.ADSENSE_CLIENT || "",

  // シリーズ（連載）の設定。キーはAirtableの series 列の選択肢と同じ名前にする。
  //   slug        : シリーズページのURL（/series/dqm6/）と、記事URLの自動生成（dqm6-day-001）に使う
  //   description : シリーズページの冒頭に表示する説明
  // ここに書いていないシリーズも表示はされるが、URLが日本語になる。
  series: {
    "マイクラDQMVI編": {
      slug: "dqm6",
      versionLabel: "DQMVI",
      description:
        "マイクラのドラクエMOD「DQMVI（DQM6）」を、初見でのんびり遊ぶプレイ日記です。仲間になったモンスターとの冒険や、配合・建築で試したことを1日ずつ記録しています。",
    },
    "マイクラDQMVII編": {
      slug: "dqm7",
      versionLabel: "DQMVII",
      description:
        "マイクラのドラクエMOD「DQMVII（DQM7）」を、のんびり遊ぶプレイ日記です。仲間モンスターとの冒険や、モンスターポート・建築で試したことを1日ずつ記録しています。",
    },
    "ポケモンチャンピオンズ編": {
      slug: "pokechamp",
      description:
        "「ポケモンチャンピオンズ」のシングルのランクマッチ日記です。レート1600から1800を目指して、パーティをどう変えたか、なぜ変えたかを記録しています。",
      // にほんブログ村（ゲームブログ ポケモンGO・ポケモン（ゲーム））
      blogmura:
        '<a href="https://game.blogmura.com/pokemon/ranking/in?p_cid=11219272" target="_blank"><img src="https://b.blogmura.com/game/pokemon/88_31.gif" width="88" height="31" border="0" alt="にほんブログ村 ゲームブログ ポケモンGO・ポケモン（ゲーム）へ" /></a><br /><a href="https://game.blogmura.com/pokemon/ranking/in?p_cid=11219272" target="_blank">にほんブログ村</a>',
    },
    "ゼルダ時オカ編": {
      slug: "zelda-oot",
      description:
        "「ゼルダの伝説 時のオカリナ」のプレイ日記です。昔3DSで遊んだ時オカを、もう一度最初から遊んで、懐かしかったところや気づいたことを1日ずつ記録しています。",
      // にほんブログ村（ゲームブログ ゼルダの伝説）
      blogmura:
        '<a href="https://game.blogmura.com/legendofzelda/ranking/in?p_cid=11219272" target="_blank"><img src="https://b.blogmura.com/game/legendofzelda/88_31.gif" width="88" height="31" border="0" alt="にほんブログ村 ゲームブログ ゼルダの伝説へ" /></a><br /><a href="https://game.blogmura.com/legendofzelda/ranking/in?p_cid=11219272" target="_blank">にほんブログ村</a>',
    },
  },

  // いいね・コメントのAPI（Cloudflare Worker のURL）。例: "https://bouken-api.xxxx.workers.dev"
  // 空なら、いいねボタンとコメント欄を表示しない。
  blogApi: (process.env.BLOG_API || "").replace(/\/+$/, ""),

  // コメント欄を出すかどうか（APIを設定していても、コメントだけ止めたいときは false にする）
  comments: true,

  // 攻略のゲームの設定。キーはAirtableの Guides テーブルの game 列の選択肢と同じ名前にする。
  //   slug        : ゲーム別攻略のURL（/guide/dqm7/）に使う
  //   name        : ゲーム別攻略ページの見出し
  //   description : ゲーム別攻略ページの冒頭に表示する説明
  //   categories  : カテゴリの並び順（ここにないカテゴリは後ろに並ぶ）
  guides: {
    DQMVI: {
      slug: "dqm6",
      name: "マイクラ DQMVI（DQM6）攻略まとめ｜ドラクエMOD6の序盤・入れ方・防衛戦",
      description: "マイクラのドラクエMOD6「DQMVI（DQM6）」の攻略まとめ。Macでの入れ方、序盤にやることの順番、どんなMODか、ランク1の防衛戦の勝ち方を、実際に遊んでつまずいたところから書いています。",
      categories: ["導入・はじめかた", "序盤の進め方", "職業・証", "仲間・配合", "建築・クラフト", "ボス・ダンジョン", "困ったとき"],
    },
    DQMVII: {
      slug: "dqm7",
      name: "DQMVII（DQM7）MOD攻略まとめ｜マイクラ ドラクエMOD7の入れ方・序盤・Q&A",
      description: "マイクラのドラクエMOD7「DQMVII（DQM7）」の攻略まとめ。MODの入れ方（Java 25・NeoForge）、最初にやること、スキルパネル、マイホーム、困ったときのQ&Aを、実際に遊んでわかったことから書いています。",
      categories: ["導入・はじめかた", "序盤の進め方", "スキル・職業", "仲間・配合", "マイホーム", "探索・地図", "防衛戦", "困ったとき"],
    },
  },

  // SNSのアカウント（IDだけを書く。空にすると表示しない）
  //   x    : Xのユーザー名（@の後ろ）。例: "bouken_diary"
  //   note : noteのID（note.com/ の後ろ）。例: "bouken_diary"
  social: {
    x: "bouken_diary",
    note: "bouken_diary",
  },

  // ブログランキングのバナー（日記と攻略の記事の最後、いいねボタンの下に並べる）
  // 各サービスでもらったバナーのHTMLを、そのまま貼る。空にしたものは表示しない。
  // 全部空なら、ひとことも含めて何も表示しない。
  //   blogmura : にほんブログ村のバナー。シリーズの設定に blogmura があれば、その記事ではそちらを使う
  //   banners  : ほかのランキングのバナー（どの記事でも同じものを出す）
  ranking: {
    message: "ランキングに参加しています。よかったら応援クリックお願いします！",
    // にほんブログ村（ゲームブログ Minecraft）
    blogmura:
      '<a href="https://game.blogmura.com/minecraft/ranking/in?p_cid=11219272" target="_blank"><img src="https://b.blogmura.com/game/minecraft/88_31.gif" width="88" height="31" border="0" alt="にほんブログ村 ゲームブログ Minecraftへ" /></a><br /><a href="https://game.blogmura.com/minecraft/ranking/in?p_cid=11219272" target="_blank">にほんブログ村</a>',
    banners: [
      // 人気ブログランキング
      '<a href="https://blog.with2.net/link/?id=2143089&follow" title="人気ブログランキングでフォロー"><img alt="人気ブログランキングでフォロー" width="296" height="46" src="https://blog.with2.net/banner/follow/2143089"></a>',
    ],
  },

  // 記事一覧でタグとして表示する順番（ここにないタグは後ろに並ぶ）
  tagOrder: ["序盤", "配合", "仲間", "建築", "ボス", "アップデート"],
};
