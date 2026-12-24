import type { Count } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

export const search: StaffTexts["search"] = {
  label: "搜索全部内容",
  found: (count: Count) => `${count.text} 个结果`,
  pages: "页面",
  cards: "已保存的银行卡",
  tooShort: "至少三个字母或两个汉字",
  nothing: "没有结果",
  all: "显示全部结果",
  nouns: { contact: "联系人", payment: "付款", card: "已保存的银行卡", mistake: "wsctl 的错误" },
  changed: "最近更新",
  atLeast: (count) => `${count}+`,
};
