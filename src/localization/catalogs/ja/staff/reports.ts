import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "お金の流れ",
    customers: "顧客と販売",
    operations: "運用",
    logs: "記録",
    files: "ファイル",
  },
  logs: {
    Activities: "誰が、いつ、何をしたか。",
    ModuleCalls: "コントロールパネル、レジストラ、決済サービスとの通信内容。",
    Mails: "送信したすべてのメールと、届いたかどうか。",
    IncomingMails: "受信したすべてのメールと、その処理結果。",
    Failures: "失敗し、対応を待っている処理。",
  },
  find: "レポートを検索",
  books: {
    about:
      "選んだ期間の仕訳を、会計担当者向けに出力します。会計ソフトで読める仕訳帳と、DATEV 用の仕訳バッチがあります。",
    notSetUp: "お金の種類ごとの勘定科目がまだ設定されていません。",
    setUp: "勘定科目を設定",
    journal: "仕訳帳（CSV）",
    datev: "DATEV（CSV）",
    datevNotSetUp: "DATEV 用のファイルには、同じ画面でコンサルタント番号とクライアント番号を入力してください。",
    datevTwoYears:
      "DATEV 用のファイルには 1 つの会計年度の日付しか含められません。1 つの会計年度内の期間を選んでください。",
    left: "DATEV 用のファイルには、ユーロで計上したものだけが含まれ、税が 2 つある請求書は含まれません。仕訳帳にはすべて含まれます。",
  },
  exports: {
    about: "顧客、ドメイン、請求書、サービス、お支払いを、選んだ列とフィルターで表計算ソフト用の表にします。",
    empty: "必要な内容の表を作成しておくと、いつでも同じ条件でダウンロードできます。",
    kind: "対象",
    kinds: {
      customers: "顧客",
      domains: "ドメイン",
      invoices: "請求書",
      services: "サービス",
      transactions: "お支払いと返金",
    },
    columns: "列",
    columnsHint: "ファイルには、ここに並んでいる順で出力されます。",
    filters: "フィルター",
    filtersHint: (most: string) =>
      `すべてのフィルターに当てはまる行だけがファイルに出力されます。最大 ${most} 個まで設定できます。`,
    add: "フィルターを追加",
    column: "列",
    test: "条件",
    tests: {
      contains: "を含む",
      is: "である",
      atLeast: "以上",
      atMost: "以下",
      from: "以降",
      until: "以前",
    },
    value: "値",
    amountHint: "各行の通貨で入力します。",
    download: "ダウンロード（CSV）",
  },
  present: (value: string) => `${value} 現在`,
  download: "表としてダウンロードする（CSV）",
  incomplete: (value: string) => `最初の ${value} 行だけを表示しています。ファイルにはすべて含まれます。`,
  chart: {
    role: "グラフ",
    legend: "表示する項目",
    inCurrency: (what: string, currency: string) => `${what}（${currency}）`,
    largest: (value: string) => `上位 ${value} 件です。すべては表にあります。`,
  },
  empty: "この期間のデータはありません。",
  change: {
    against: (period: string) => `（比較対象：${period}）`,
    more: (share: string) => `${share} 増`,
    less: (share: string) => `${share} 減`,
    same: "変化なし",
    fromNothing: "以前はなし",
  },
};
