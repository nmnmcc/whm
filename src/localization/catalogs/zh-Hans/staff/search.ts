import type { Count } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

export const search: StaffTexts["search"] = {
  label: "搜索全部内容",
  keys: "在任何页面按 / 键即可打开搜索。",
  found: (count: Count) => `${count.text} 个结果`,
  pages: "页面",
  cards: "已保存的银行卡",
  tooShort: "请至少输入三个字母或两个汉字。",
  nothing: "没有找到任何内容。",
  all: "显示全部结果",
  list: "显示完整列表",
  what: "客户和联系人可按姓名、公司、邮箱、电话或税号查找，服务可按域名、用户名或 IP 地址查找，付款可按支付平台的编号查找，已保存的银行卡可按末四位查找，其他内容可按编号或名称查找。wsctl 的错误可按显示的代码查找。",
};
