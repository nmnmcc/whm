import type { CustomerTexts } from "../../en/customer/index.ts";

/** The texts of the pages about the projects of the customer. */
export const projects: CustomerTexts["projects"] = {
  title: "プロジェクト",
  state: "ステータス",
  progress: "進捗",
  empty: "プロジェクトはありません",
  noFiles: "ファイルはありません",
  all: "すべて",
  open: "進行中",
  done: "完了",
  begin: "開始日",
  fee: "費用",
  upload: "アップロード",
  source: "関連元",
  confirm: "確認する",
  giveBack: "差し戻す",
  note: "備考",
  reply: "メッセージ",
  hourly: (price) => `1 時間あたり ${price}`,
  forTime: (price, hours) => `${price}（${hours}）`,
  ofLimit: (sofar, limit) => (limit === null ? sofar : `${sofar} / ${limit}`),
  ticket: (number) => `お問い合わせ ${number}`,
  settled: "タスクの完了",
  handedBack: "サポート担当へ差し戻し",
};
