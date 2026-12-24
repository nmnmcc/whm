import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("zh-Hans");

export const connections: StaffTexts["connections"] = {
  type: "类型",
  service: "服务",
  kinds: {
    gateway: "收款",
    registrar: "域名",
    mail: "邮件",
    hook: "通知",
    signIn: "登录",
    accessPoint: "电子账单",
    authority: "税",
  },
  states: { good: "正常", failing: "失败", waits: "等待授权", off: "已停用" },
  problems: "异常",
  allOff: "已停用",
  find: "名称或服务",
  lastDays: (count) => plural(count, { other: `最近 ${count.text} 天` }),
  days: {
    good: (count) => plural(count, { other: `${count.text} 天无失败` }),
    failed: (count) => plural(count, { other: `${count.text} 天有失败` }),
    unused: (count) => plural(count, { other: `${count.text} 天未使用` }),
  },
  succeededAt: "上次成功",
  test: "测试",
  testAll: "全部测试",
  works: (name) => `${name} 连接正常`,
  fails: (name) => `${name} 连接失败`,
  sent: "测试已发送",
  untried: (name) => `${name} 没有可用的测试`,
  tested: (count) => plural(count, { other: `已测试 ${count.text} 个连接` }),
  none: "没有连接",
  credentials: "凭据",
  mailAccess: "密码、API 密钥或授权",
  address: "地址",
  existing: "已有",
  add: "设置",
};
