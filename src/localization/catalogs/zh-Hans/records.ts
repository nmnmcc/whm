import { Array } from "effect";

import type { RecordKind, TicketChange } from "#domain/Activity";
import { endonyms } from "#domain/Language";

import type { Messages } from "../../Messages.ts";
import { vocabulary } from "./vocabulary.ts";

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `${company} – 账单 ${number}`,
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what}（${period}）`,
  option: (name, choice) => `${name}：${choice}`,
  setupFee: (name) => `${name} – 开通费`,
  promotion: (code, name) => `优惠码 ${code} – ${name}`,
  registration: (domain, n) => `注册域名 ${domain}，${n.text} 年`,
  transfer: (domain, n) => `转入域名 ${domain}，延长 ${n.text} 年`,
  renewal: (domain, n) => `续费域名 ${domain}，${n.text} 年`,
  change: (from, to) => `由 ${from} 变更为 ${to}`,
  changedOptions: (name) => `变更 ${name} 的选项`,
  quote: (number, subject) => `报价单 ${number}：${subject}`,
  times: (count, what) => `${what} × ${count}`,
  lateFee: "逾期付款费用",
  funds: "账户余额充值",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "逾期未付款",
  Staff: ({ note }) => note,
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `用于支付账单 ${number}`,
  Overpaid: ({ invoice: number }) => `账单 ${number} 的多付款项`,
  FundsAdded: ({ invoice: number }) => `通过账单 ${number} 充值`,
  InvoiceCancelled: ({ invoice: number }) => `账单 ${number} 取消后退回`,
  InvoiceReduced: ({ invoice: number }) => `账单 ${number} 减额后退回`,
  PaymentCredited: ({ payment }) => `付款 ${payment} 退至余额`,
  RefundTaken: ({ refund }) => `随退款 ${refund} 扣回`,
  WrittenOff: ({ refund }) => `核销：退款 ${refund} 中含有已使用的余额`,
  Downgraded: ({ service }) => `${service} 未使用的时长`,
  Commission: () => "推广佣金",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  addon: "附加项目",
  admin: "管理员",
  affiliate: "推广账户",
  announcement: "公告",
  apiKey: "API 密钥",
  article: "文章",
  authority: "税务机关",
  cannedReply: "预设回复",
  category: "分类",
  contact: "联系人",
  currency: "货币",
  customer: "客户",
  customerGroup: "客户组",
  department: "部门",
  download: "下载文件",
  gateway: "付款方式",
  mailAccount: "邮件账户",
  mailFilter: "邮件过滤条件",
  networkIssue: "网络事件",
  optionGroup: "选项组",
  picture: "图片",
  product: "产品",
  productGroup: "产品组",
  promotion: "优惠",
  quote: "报价单",
  registrar: "注册商",
  role: "角色",
  server: "服务器",
  settings: "设置",
  taxRule: "税务规则",
  template: "邮件模板",
  ticketRule: "工单规则",
  ticketStatus: "工单状态",
  tld: "域名后缀",
};

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `创建账单草稿，金额 ${format.money(total)}`,
  DraftEdited: () => "修改账单草稿",
  DraftCancelled: () => "取消账单草稿",
  InvoiceCreated: ({ invoice: number, total }) => `创建账单 ${number}，金额 ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `开具账单 ${number}`,
  InvoiceEdited: ({ invoice: number }) => `修改账单 ${number}`,
  InvoiceReduced: ({ invoice: number }) => `移除账单 ${number} 中的部分项目`,
  InvoiceCancelled: ({ invoice: number }) => `取消账单 ${number}`,
  InvoiceWaived: ({ invoice: number }) => `取消账单 ${number}，并免除相应时段的费用`,
  InvoicePaid: ({ invoice: number }) => `账单 ${number} 已付清`,
  LateFeeAdded: ({ invoice: number, fee }) => `为账单 ${number} 加收逾期费用 ${format.money(fee)}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `通过 ${gateway} 收到账单 ${number} 的付款 ${format.money(amount)}（${reference}）`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `退还账单 ${number} 的付款 ${reference}，金额 ${format.money(amount)}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `将账单 ${number} 的付款 ${reference} 中的 ${format.money(amount)} 转为余额`,
  ChargeFailed: ({ invoice: number, gateway, reason }) => `通过 ${gateway} 自动扣款账单 ${number} 失败：${reason}`,
  CreditAdjusted: ({ amount, note }) => `调整余额 ${format.money(amount)}：${note}`,
  PayMethodKept: ({ label }) => `保存付款方式 ${label}`,
  PayMethodPreferred: ({ label }) => `将付款方式 ${label} 设为自动扣款方式`,
  PayMethodRemoved: ({ label }) => `移除付款方式 ${label}`,
  OrderPlaced: ({ order }) => `提交订单 ${order}`,
  OrderAccepted: ({ order }) => `接受订单 ${order}`,
  OrderCancelled: ({ order }) => `取消订单 ${order}`,
  OrderMarkedFraud: ({ order }) => `将订单 ${order} 标记为欺诈`,
  ServiceEdited: ({ service }) => `修改服务 ${service}`,
  ServicePasswordShown: ({ service }) => `查看服务 ${service} 的密码`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `开通服务 ${service}`,
      suspend: `暂停服务 ${service}`,
      unsuspend: `恢复服务 ${service}`,
      terminate: `删除服务 ${service}`,
      change: `在控制面板变更服务 ${service} 的套餐`,
      password: `修改服务 ${service} 的密码`,
      login: `登录服务 ${service} 的控制面板`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `申请立即取消服务 ${service}`,
      end_of_period: `申请在到期时取消服务 ${service}`,
    })[kind],
  CancellationDismissed: ({ service }) => `撤销服务 ${service} 的取消申请`,
  UpgradeApplied: ({ service }) => `变更服务 ${service} 的套餐`,
  AddonOrdered: ({ service, addon }) => `为服务 ${service} 订购附加项目 ${addon}`,
  DomainEdited: ({ domain }) => `修改域名 ${format.host(domain)}`,
  DomainActed: ({ domain, action }) =>
    ({
      register: `注册域名 ${format.host(domain)}`,
      transfer: `发起域名 ${format.host(domain)} 的转入`,
      renew: `续费域名 ${format.host(domain)}`,
      sync: `与注册商同步域名 ${format.host(domain)}`,
      nameservers: `修改域名 ${format.host(domain)} 的域名服务器`,
      lock: `锁定域名 ${format.host(domain)}，禁止转移`,
      unlock: `解锁域名 ${format.host(domain)}，允许转移`,
      authCode: `获取域名 ${format.host(domain)} 的转移码`,
    })[action],
  AutoRenewChanged: ({ domain, on }) => `${on ? "开启" : "关闭"}域名 ${format.host(domain)} 的自动续费`,
  AffiliateJoined: () => "加入推广计划",
  CommissionPaid: ({ amount }) => `将佣金 ${format.money(amount)} 转为余额`,
  CommissionApproved: ({ amount }) => `批准佣金 ${format.money(amount)}`,
  CommissionReversed: ({ amount }) => `撤销佣金 ${format.money(amount)}`,
  CommissionSettled: ({ amount, reference }) => `登记佣金 ${format.money(amount)} 的支付（${reference}）`,
  QuoteDelivered: ({ quote }) => `发送报价单 ${quote}`,
  QuoteAccepted: ({ quote, invoice: number }) => `接受报价单 ${quote}，生成账单 ${number}`,
  QuoteDeclined: ({ quote }) => `拒绝报价单 ${quote}`,
  MessageSent: ({ subject, customers }) => `向 ${format.number(customers)} 位客户发送消息“${subject}”`,
  TicketOpened: ({ ticket }) => `提交工单 ${ticket}`,
  TicketReplied: ({ ticket }) => `回复工单 ${ticket}`,
  TicketNoted: ({ ticket }) => `为工单 ${ticket} 添加内部备注`,
  TicketMailAdmitted: ({ sender, ticket }) => `将 ${sender} 的邮件加入工单 ${ticket}`,
  TicketMailDismissed: ({ sender, ticket }) => `舍弃工单 ${ticket} 中来自 ${sender} 的邮件`,
  TicketEdited: ({ ticket, changes }) => `修改工单 ${ticket}：${Array.join(Array.map(changes, changed), "；")}`,
  TicketDeleted: ({ ticket }) => `删除工单 ${ticket}`,
  TicketsMerged: ({ ticket, merged }) => `将工单 ${format.list(merged)} 合并到工单 ${ticket}`,
  TicketSplit: ({ ticket, into }) => `将工单 ${ticket} 的部分消息拆分为新工单 ${into}`,
  TicketMessageEdited: ({ ticket }) => `修改工单 ${ticket} 中的一条消息`,
  TicketMessageDeleted: ({ ticket }) => `删除工单 ${ticket} 中的一条消息`,
  TicketRuled: ({ rule, ticket }) => `对工单 ${ticket} 执行了规则“${rule}”`,
  TicketPlanned: ({ ticket }) => `为工单 ${ticket} 安排了计划操作`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `执行了工单 ${ticket} 的计划操作`,
      dropped: `取消了工单 ${ticket} 的计划操作`,
      failed: `工单 ${ticket} 的计划操作失败`,
    })[state],
  TicketJudged: ({ ticket }) => `评价了工单 ${ticket} 的帮助`,
  TicketClosed: ({ ticket }) => `关闭工单 ${ticket}`,
  AccountCreated: () => "创建账户",
  AccountClosed: () => "关闭账户",
  ProfileChanged: () => "修改账户资料",
  EmailChanged: ({ email }) => `将电子邮箱改为 ${email}`,
  EmailVerified: () => "验证电子邮箱",
  TaxIdConfirmed: ({ taxId }) => `税务机关确认税号 ${taxId} 有效`,
  TaxIdUnknown: ({ taxId }) => `税务机关查无税号 ${taxId}`,
  PasswordChanged: () => "修改密码",
  PasswordResetRequested: () => "申请重置密码",
  TotpEnabled: () => "开启两步验证",
  TotpDisabled: () => "关闭两步验证",
  SignedIn: () => "登录",
  SignInFailed: () => "登录失败",
  ActingBegun: () => "开始代客户操作",
  RecordSaved: ({ record, name }) => `保存${records[record]} ${name}`,
  RecordDeleted: ({ record, name }) => `删除${records[record]} ${name}`,
  TextReworded: ({ language, text }) => `更改了页面文字（${endonyms[language]}）：${text}`,
  RecordsArranged: ({ record }) => `调整顺序：${records[record]}`,
  UnionRulesAdded: ({ rules }) => `为欧盟添加了 ${format.number(rules)} 条税务规则`,
  TaxRateChanged: ({ before, country, rate }) =>
    `${format.country(country)}的税率由 ${format.rate(before)} 变为 ${format.rate(rate)}`,
  JobRetried: ({ task, subject }) => `重试失败的任务：${vocabulary.task[task]}（${subject}）`,
  JobDismissed: ({ task, subject }) => `放弃失败的任务：${vocabulary.task[task]}（${subject}）`,
  DailyWorkOrdered: () => "手动启动每日任务",
  DailyWorkDone: ({ failures }) =>
    failures === 0 ? "完成每日任务" : `完成每日任务，其中 ${format.number(failures)} 项失败`,
});

export const installation: Messages["installation"] = {
  full: "完全访问权限",
  support: "技术支持",
  billing: "账单与付款",
  onHold: "搁置",
  inProgress: "处理中",
};
