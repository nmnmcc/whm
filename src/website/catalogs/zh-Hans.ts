import { name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: `${name}（wsctl）`,
  description: `${name}（wsctl）是主机服务商使用的自由软件，涵盖计费、开通与客服。`,
  heading: "规模\n与秩序",
  kind: "主机服务商的管理软件",
  thought: [
    ["主机业务由合约、", "机器与时间构成。"],
    [`${name} `, "将三者纳入同一个系统。"],
  ],
  ideas: {
    record: { name: "记录", about: "每一次变更都留有记录。" },
    time: { name: "时间", about: "续期、付款与到期，按日期执行。" },
    rule: { name: "规则", about: "账目的规则由数据库执行。" },
    ownership: { name: "归属", about: "软件与数据归运行者所有。" },
  },
  docs: "文档",
  demo: "演示",
  source: "源代码",
  menu: "网站",
  status: (version) => `${version} 版开发中`,
  missing: "您要找的页面不存在，或者已经不在了。",
};
