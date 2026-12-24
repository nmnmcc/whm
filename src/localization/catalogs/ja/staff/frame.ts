import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  consequences: {
    mails: "メール",
    suspension: (service: string) => `${service} の停止`,
    never: "停止なし",
  },
  related: "関連",
  areas: {
    overview: "ワークベンチ",
    customers: "顧客",
    sales: "販売",
    billing: "請求",
    support: "サポート",
    catalog: "商品",
    operations: "運用",
    reports: "レポート",
    setup: "設定",
  },
  groups: {
    notes: "メモ",
    mailing: "一斉配信",
    changes: "変更と解約",
    payments: "入出金",
    balances: "残高と返還・追加請求",
    files: "ファイル",
    extras: "構成・追加オプション",
    health: "稼働状況",
    work: "自動タスク",
    records: "記録",
  },
  keys: {
    title: "キーボードショートカット",
    list: "一覧",
    everywhere: "全般",
    jumps: "移動",
    next: "次の行",
    previous: "前の行",
    open: "開く",
    tick: "選択",
    ends: "最初、最後の行",
    send: "保存、送信",
    control: "Ctrl",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新規",
  nouns: {
    todo: "タスク",
    event: "予定",
    note: "メモ",
  },
  forbidden: {
    needed: "必要な権限",
    address: "アドレス",
  },
  waiting: (count) => `未対応：${count} 件`,
  closed: "顧客向けページは閉鎖中",
};
