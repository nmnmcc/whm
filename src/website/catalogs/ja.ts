import { name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: `${name}（wsctl）`,
  description: `${name}（wsctl）は、ホスティング事業者のためのオープンソースの請求・自動化システムです。WHMCS に代わる選択肢として、自社のサーバーで動きます。`,
  kind: "ホスティング事業者のための管理ソフトウェア",
  docs: "ドキュメント",
  source: "ソースコード",
  demo: "デモを開く",
  menu: "サイト",
  status: (version) => `バージョン ${version} を開発中`,
  opening: {
    heading: ["主導権は、", "あなたの手に。"],
    about: ["WHMCS に代わるオープンソース。", "請求、入金、開通、サポートを、", "自社のサーバーで。"],
  },
  workbench: {
    income: "継続収入",
    customers: "顧客",
    services: "サービス",
    type: "種類",
    subject: "対象",
    customer: "顧客",
    status: "状態",
    ticket: "お問い合わせ",
    order: "注文",
    service: "サービス",
    invoice: "請求書",
    cancellation: "解約",
    unanswered: "未返信",
    paid: "支払い済み",
    failed: "開通失敗",
    overdue: "期限超過",
    requested: "申請済み",
  },
  money: {
    heading: ["入金がなければ、", ["支払い済みに", "ならない。"]],
    about: "支払い済みかどうかは、入金と残高の記録だけで決まります。手書きの SQL でも越えられません。",
    booked: "入金あり",
    unbooked: "入金なし",
  },
  connections: {
    heading: ["お使いのものに、", "つながる。"],
    about: "足りないパネル、決済サービス、レジストラはプラグインで追加できます。",
    kinds: {
      panels: "ホスティングパネル",
      machines: "仮想サーバーとゲームサーバー",
      payments: "決済",
      domains: "ドメイン",
      taxes: "税と電子請求書",
    },
    untried: "これらの接続は模擬システムで試験したもので、実際のアカウントではまだ試していません。",
  },
  move: {
    heading: ["まず試しに移行。", ["今のシステムは", "そのまま。"]],
    about:
      "一件ずつ確かめ、最後にすべて取り消します。bcrypt、argon2id、PBKDF2 でハッシュ化されたパスワードはそのまま使えます。",
    old: "今のシステム",
    rehearsal: "試行",
    untried: "WHMCS からの移行は公開 API の資料に基づいており、実際のサイトではまだ試していません。",
  },
  licence: {
    heading: ["顧客が何人でも、", ["ライセンス料は", "ゼロ。"]],
    about: "ソースコードは AGPL ですべて公開しています。私たちがいなくなっても使い続けられます。",
    counts: { customers: "顧客", services: "サービス", invoices: "請求書", fee: "ライセンス料" },
  },
  speed: {
    heading: "10 倍以上の速さ。",
    about: "同じマシンと同じデータで、プログラムごとに 1 コアを使い、一日のさまざまなページを処理した結果です。",
    unit: "ページ/秒",
    method: "測定方法",
  },
  end: {
    heading: ["信じる前に、", "試してください。"],
    about: "まだ新しく、本番環境で使っている事業者はいません。システム全体がブラウザで開きます。",
  },
  missing: "お探しのページは存在しないか、なくなりました。",
};
