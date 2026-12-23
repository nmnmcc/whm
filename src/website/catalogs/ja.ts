import { name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: `${name}（wsctl）`,
  description: `${name}（wsctl）は、ホスティング事業者のためのフリーソフトウェアです。請求、開通、サポートを扱います。`,
  heading: "規模と\n秩序",
  kind: "ホスティング事業者のための管理ソフトウェア",
  thought: [
    ["ホスティング事業は、", "契約と機械と時間から", "成り立ちます。"],
    [`${name} は、`, "それらを一つの", "システムに収めます。"],
  ],
  ideas: {
    record: { name: "記録", about: "すべての変更が記録に残ります。" },
    time: { name: "時間", about: "更新、支払い、期限は日付に従います。" },
    rule: { name: "規則", about: "帳簿の規則はデータベースが守ります。" },
    ownership: { name: "所有", about: "ソフトウェアもデータも、運用する人のものです。" },
  },
  docs: "ドキュメント",
  demo: "デモ",
  source: "ソースコード",
  menu: "サイト",
  status: (version) => `バージョン ${version} を開発中`,
  missing: "お探しのページは存在しないか、なくなりました。",
};
