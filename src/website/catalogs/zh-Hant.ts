import { name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: `${name}（wsctl）`,
  description: `${name}（wsctl）是主機服務商使用的自由軟體，涵蓋計費、開通與客服。`,
  heading: "規模\n與秩序",
  kind: "主機服務商的管理軟體",
  thought: [
    ["主機業務由合約、", "機器與時間構成。"],
    [`${name} `, "將三者納入同一個系統。"],
  ],
  ideas: {
    record: { name: "記錄", about: "每一次變更都留有記錄。" },
    time: { name: "時間", about: "續期、付款與到期，按日期執行。" },
    rule: { name: "規則", about: "帳目的規則由資料庫執行。" },
    ownership: { name: "歸屬", about: "軟體與資料歸營運者所有。" },
  },
  docs: "文件",
  demo: "展示",
  source: "原始碼",
  menu: "網站",
  status: (version) => `${version} 版開發中`,
  missing: "您要找的頁面不存在，或者已經不在了。",
};
