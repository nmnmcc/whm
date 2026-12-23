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
    about:
      "価格はすべてサーバーが計算し直します。支払い済みかどうかは入金と残高の記録だけで決まり、その規則はデータベースにあります。手書きの SQL でも越えられません。",
    attempts: {
      free: "€120.00 の注文を合計 €0.00 で送信",
      marked: "入金の記録なしに請求書を支払い済みへ変更",
      twice: "同じ支払いを二度記帳",
      refund: "€45.00 の入金に €50.00 を返金",
    },
    refused: "拒否",
  },
  connections: {
    heading: ["お使いのものに、", "つながる。"],
    about:
      "足りないパネル、決済サービス、レジストラはプラグインで追加できます。上にあるパネル、決済サービス、レジストラもすべてプラグインです。",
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
      "顧客、サービス、ドメイン、請求書、お問い合わせを、WHMCS の API または CSV ファイルから読み込みます。試行では一件ずつ結果を示し、最後にすべて取り消します。bcrypt、argon2id、PBKDF2 でハッシュ化されたパスワードはそのまま使えます。",
    columns: { records: "記録", read: "読み込み", ready: "移行可", wrong: "要修正" },
    records: {
      customers: "顧客",
      services: "サービス",
      domains: "ドメイン",
      invoices: "請求書",
      tickets: "お問い合わせ",
    },
    done: "試行が終わりました。データは残していません。",
    sample: "サンプルデータ",
    untried: "WHMCS からの移行は公開 API の資料に基づいており、実際のサイトではまだ試していません。",
  },
  licence: {
    heading: ["顧客が何人でも、", ["ライセンス料は", "ゼロ。"]],
    about:
      "ソースコードは AGPL ですべて公開しています。読むことも変えることもでき、私たちがいなくなっても使い続けられます。",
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
    about: "まだ新しく、本番環境で使っている事業者はいません。システム全体がブラウザで開き、ソースコードも読めます。",
  },
  missing: "お探しのページは存在しないか、なくなりました。",
};
