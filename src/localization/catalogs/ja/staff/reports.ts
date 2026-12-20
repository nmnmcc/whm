import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "お金の流れ",
    customers: "顧客と販売",
    operations: "運用",
    logs: "記録",
  },
  logs: {
    Health: "確認が必要なことと、wsctl の動作環境。",
    DailyWork: "日次処理が毎日何をしたか、予定どおりに実行されたか。",
    Activities: "誰が、いつ、何をしたか。",
    ModuleCalls: "コントロールパネル、レジストラ、決済サービスとの通信内容。",
    Mails: "送信したすべてのメールと、届いたかどうか。",
    IncomingMails: "受信したすべてのメールと、その処理結果。",
    Failures: "失敗し、対応を待っている処理。",
  },
  find: "レポートを検索",
  from: "開始日",
  until: "終了日",
  present: (value: string) => `${value} 現在`,
  download: "表としてダウンロードする（CSV）",
  incomplete: (value: string) => `最初の ${value} 行だけを表示しています。ファイルにはすべて含まれます。`,
  chart: {
    role: "グラフ",
    legend: "表示する項目",
    inCurrency: (what: string, currency: string) => `${what}（${currency}）`,
    largest: (value: string) => `上位 ${value} 件です。すべては表にあります。`,
  },
  span: "期間",
  spans: {
    this_month: "今月",
    last_month: "先月",
    this_quarter: "今四半期",
    this_year: "今年",
    twelve_months: "過去 12 か月",
  },
  byDays: "日付を指定",
  empty: "この期間のデータはありません。",
  change: {
    against: (period: string) => `（比較対象：${period}）`,
    more: (share: string) => `${share} 増`,
    less: (share: string) => `${share} 減`,
    same: "変化なし",
    fromNothing: "以前はなし",
  },
};
