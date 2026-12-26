import { Array } from "effect";

import type { ProjectChange, RecordKind, TicketChange } from "#domain/Activity";
import type { DailyTask } from "#domain/DailyWork";
import { endonyms } from "#domain/Language";
import type { ContactPermission, ServerCheck, SignInNotice, SignInWay } from "#domain/Vocabulary";
import { outlineOf } from "#domain/Zone";

import type { Format } from "../../Format.ts";
import { listed } from "../../Listed.ts";
import type { Messages } from "../../Messages.ts";
import { vocabulary } from "./vocabulary.ts";

export const device: Messages["device"] = ({ browser, system }) =>
  browser === null || system === null ? (browser ?? system ?? "未知设备") : `${system} 上的 ${browser}`;

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `${company} – 账单 ${number}`,
  keeping: (company) => `${company} – 付款方式`,
  onward: "前往支付平台",
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what}（${period}）`,
  worked: (what, hours, rate) => `${what}（${hours} 小时 × ${rate}）`,
  projectTask: (project, task) => `${project}：${task}`,
  option: (name, choice) => `${name}：${choice}`,
  setupFee: (name) => `${name} – 开通费`,
  unused: (name) => `${name}，未使用的天数`,
  promotion: (code, name) => `优惠码 ${code} – ${name}`,
  registration: (domain, n) => `注册域名 ${domain}，${n.text} 年`,
  transfer: (domain, n) => `转入域名 ${domain}，延长 ${n.text} 年`,
  renewal: (domain, n) => `续费域名 ${domain}，${n.text} 年`,
  forYears: {
    register: (n) => `注册，${n.text} 年`,
    transfer: (n) => `转入，延长 ${n.text} 年`,
  },
  change: (from, to) => `由 ${from} 变更为 ${to}`,
  changedOptions: (name) => `变更 ${name} 的选项`,
  priceThen: (price, cycle) => `之后的价格：${price}，${cycle}`,
  serviceGoesOn: (name) => `${name} 续费`,
  domainGoesOn: "续费",
  usage: (metric, what) => `${metric}：${what}`,
  used: {
    average: (used, included) => `每日平均：${used}${included === null ? "" : `，已包含：${included}`}`,
    sum: (used, included) => `用量：${used}${included === null ? "" : `，已包含：${included}`}`,
  },
  charged: (quantity, price, part, amount) =>
    `${quantity} × ${price}${part === null ? "" : ` × 当月的 ${part}`} = ${amount}`,
  quote: (number, subject) => `报价单 ${number}：${subject}`,
  deposit: (share, what) => `预付款（${share}）：${what}`,
  rest: (share, what) => `余款（${share}）：${what}`,
  lateFee: "逾期付款费用",
  late: {
    grace: (domain) => `${domain} 逾期续费的费用`,
    redemption: (domain) => `${domain} 的赎回费用`,
  },
  funds: "账户余额充值",
  refunded: "付款已退还",
  withdrawn: "账单已取消",
  replaced: "已由另一张账单替换",
  taxIdConfirmed: "增值税号已确认，适用反向征收",
  paidLate: "付款逾期",
  neverPaid: "未付款",
  waived: "余额免付",
  serviceEnds: "服务不再继续",
  handedOver: "已转移给其他客户",
  paused: "服务暂停期间不计费",
  notRenewed: "域名不再续费",
  extraEnds: "域名附加服务已结束",
  changeWithdrawn: "变更已撤回",
  orderWithdrawn: "订单已取消",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "逾期未付款",
  WithParent: () => "所属服务已暂停",
  Limit: () => "已达到本月用量上限",
  Staff: ({ note }) => (note === "" ? "员工决定" : note),
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `用于支付账单 ${number}`,
  Overpaid: ({ invoice: number }) => `账单 ${number} 的多付款项`,
  FundsAdded: ({ invoice: number }) => `通过账单 ${number} 充值`,
  Received: ({ payment }) => `付款 ${payment}`,
  PaidOut: ({ payment }) => `出款 ${payment}`,
  InvoiceCancelled: ({ invoice: number }) => `账单 ${number} 取消后退回`,
  InvoiceReduced: ({ invoice: number }) => `账单 ${number} 减额后退回`,
  PaymentCredited: ({ payment }) => `付款 ${payment} 退至余额`,
  OrderWithdrawn: ({ order }) => `已撤销订单 ${order} 的付款`,
  RefundTaken: ({ refund }) => `随退款 ${refund} 扣回`,
  PaymentStruck: ({ payment }) => `付款 ${payment} 已从账目中撤销`,
  WrittenOff: ({ refund }) => `核销：退款 ${refund} 中含有已使用的余额`,
  Downgraded: ({ service }) => `${service} 未使用的时长`,
  Commission: () => "推广佣金",
  PayoutRequested: () => "提取至银行账户",
  PayoutReturned: () => "提取未完成",
  Imported: () => "从原有系统转入",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

/** The same for a project. */
const projectChanged = ({ field, from, to }: ProjectChange): string =>
  `${vocabulary.projectField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  admin: "管理员",
  affiliate: "推广账户",
  announcement: "公告",
  apiKey: "API 密钥",
  article: "文章",
  block: "屏蔽规则",
  trustedNetwork: "允许的网络",
  identity_provider: "登录服务",
  captcha: "防机器人保护",
  application: "应用",
  accessPoint: "Peppol 接入点",
  authority: "税务机关",
  staffNote: "便笺",
  calendarEvent: "日程",
  campaign: "邮件活动",
  cannedReply: "预设回复",
  category: "分类",
  contact: "联系人",
  currency: "货币",
  customer: "客户",
  customerGroup: "客户组",
  department: "部门",
  dispatch: "定期发送",
  domain: "域名",
  followUp: "跟进邮件",
  extensionCategory: "后缀分类",
  field: "自定义字段",
  download: "下载文件",
  export: "导出",
  gateway: "支付平台",
  hook: "通知",
  mailAccount: "邮件账户",
  mailFilter: "邮件过滤条件",
  networkIssue: "网络事件",
  optionGroup: "选项组",
  order: "订单",
  plugin: "插件",
  picture: "图片",
  product: "产品",
  productGroup: "产品组",
  projectStatus: "项目状态",
  promotion: "优惠",
  quote: "报价单",
  registrar: "注册商",
  role: "角色",
  savedView: "视图",
  server: "服务器",
  serverGroup: "服务器组",
  service: "服务",
  store: "存储桶",
  settings: "设置",
  taskList: "任务清单",
  taxRule: "税务规则",
  template: "邮件模板",
  ticketRule: "工单规则",
  ticketStatus: "工单状态",
  tld: "域名后缀",
  user: "用户",
};

const dailyTasks = ({ list }: Format, tasks: ReadonlyArray<DailyTask>): string =>
  list(Array.map(tasks, (task) => vocabulary.dailyTask[task]));

/** Where a server is asked whether it works. */
const asked = ({ list }: Format, checks: ReadonlyArray<ServerCheck>): string =>
  list(Array.map(checks, (check) => vocabulary.serverPart[check]));

/** With what somebody signed in, if that is known. */
const signedInWith = ({ list }: Format, ways: ReadonlyArray<SignInWay>): string =>
  Array.isReadonlyArrayEmpty(ways) ? "" : `（${list(Array.map(ways, (way) => vocabulary.signInWay[way]))}）`;

/** What somebody has mails about that concerns how they sign in. */
const noticed = ({ list }: Format, notices: ReadonlyArray<SignInNotice>): string =>
  Array.isReadonlyArrayEmpty(notices) ? "无" : list(Array.map(notices, (notice) => vocabulary.signInNotice[notice]));

const allowed = (format: Format, permissions: ReadonlyArray<ContactPermission>) =>
  format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]));

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `创建账单草稿，金额 ${format.money(total)}`,
  DraftDeleted: ({ total }) => `删除账单草稿，金额 ${format.money(total)}`,
  DraftEdited: () => "修改账单草稿",
  DraftCancelled: () => "取消账单草稿",
  InvoiceCreated: ({ invoice: number, total }) => `创建账单 ${number}，金额 ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `开具账单 ${number}`,
  InvoiceEdited: ({ invoice: number }) => `修改账单 ${number}`,
  InvoiceReduced: ({ invoice: number }) => `移除账单 ${number} 中的部分项目`,
  InvoiceCancelled: ({ invoice: number }) => `取消账单 ${number}`,
  InvoicePaid: ({ invoice: number }) => `账单 ${number} 已付清`,
  LateFeeAdded: ({ invoice: number, fee }) => `为账单 ${number} 加收逾期费用 ${format.money(fee)}`,
  InvoiceDeferred: ({ invoice: number, due }) => `将账单 ${number} 的付款期限延至 ${format.day(due)}`,
  InvoiceResent: ({ invoice: number }) => `重新发送账单 ${number}`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === "" ? `取消账单 ${number} 的支付平台` : `将账单 ${number} 的支付平台设为 ${gateway}`,
  InvoiceReplaced: ({ invoice: number, by }) => `用 ${by} 替换账单 ${number}`,
  InvoiceHeld: ({ invoice: number, hold }) => `搁置账单 ${number}：${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `解除搁置账单 ${number}`,
  InvoiceReopened: ({ invoice: number }) => `账单 ${number} 恢复为未付`,
  CreditNoteIssued: ({ invoice: number, note, total }) =>
    `针对账单 ${number} 开具贷项通知单 ${note}，金额 ${format.money(total)}`,
  DebitNoteIssued: ({ invoice: number, note, total }) =>
    `针对账单 ${number} 开具借项通知单 ${note}，金额 ${format.money(total)}`,
  PaymentStruck: ({ invoice: number, amount, reference }) =>
    `撤销账单 ${number} 的付款记录 ${reference}，金额 ${format.money(amount)}`,
  NumberAdvanced: ({ document, number }) => `设置下一个编号：${vocabulary.documentKind[document]} ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `通过 ${gateway} 收到账单 ${number} 的付款 ${format.money(amount)}（${reference}）`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `退还账单 ${number} 的付款 ${reference}，金额 ${format.money(amount)}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `将账单 ${number} 的付款 ${reference} 中的 ${format.money(amount)} 转为余额`,
  PaymentBegun: ({ invoice: number, gateway, amount }) =>
    `开始通过 ${gateway} 支付账单 ${number}：${format.money(amount)}`,
  PaymentFailed: ({ invoice: number, gateway, reason }) => `通过 ${gateway} 支付账单 ${number} 失败：${reason}`,
  ChargeFailed: ({ invoice: number, gateway, method, amount, reason }) =>
    `通过 ${gateway}${method === "" ? "" : `（${method}）`} 自动扣款账单 ${number}（${format.money(amount)}）失败：${reason}`,
  RefundFailed: ({ gateway, payment, refund, reason }) =>
    `通过 ${gateway} 退还付款 ${payment}（${refund}）失败：${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `通过 ${gateway} 收到 ${format.money(amount)}，不对应账单（${reference}）`,
  MoneyPaidOut: ({ amount, gateway, reference }) =>
    `通过 ${gateway} 向客户付款 ${format.money(amount)}（${reference}）`,
  MoneyReturned: ({ amount, reference }) => `退还付款 ${reference} 中不对应账单的 ${format.money(amount)}`,
  MoneyStruck: ({ amount, reference }) => `从账目中撤销交易 ${reference} 的 ${format.money(amount)}`,
  TransactionEdited: ({ reference }) => `编辑交易 ${reference}`,
  BankStatementRead: ({ account, count }) => `导入 ${account} 的银行对账单：${format.number(count)} 笔新到账`,
  BankEntriesIgnored: ({ count }) => `忽略 ${format.number(count)} 笔银行到账`,
  BankEntriesReopened: ({ count }) => `重新打开 ${format.number(count)} 笔银行到账`,
  InvoicesGathered: ({ amount, invoices }) => `将 ${invoices} 合并为一笔 ${format.money(amount)} 的付款`,
  PaymentLinkMade: ({ amount, invoices, recipient, until }) =>
    recipient === null
      ? `创建了 ${invoices} 的付款链接：${format.money(amount)}，有效期至 ${format.day(until)}`
      : `已将 ${invoices} 的付款链接发送至 ${recipient}：${format.money(amount)}，有效期至 ${format.day(until)}`,
  PaymentLinkWithdrawn: ({ invoices, recipient }) =>
    recipient === null ? `撤销了 ${invoices} 的付款链接` : `撤销了发送至 ${recipient} 的 ${invoices} 付款链接`,
  MethodLinkSent: ({ recipient, until }) => `已将添加付款方式的链接发送至 ${recipient}，有效期至 ${format.day(until)}`,
  MethodLinkWithdrawn: ({ recipient }) => `撤销了发送至 ${recipient} 的付款方式链接`,
  PaymentReminded: ({ amount, invoices }) => `已提醒付款 ${invoices}：待付 ${format.money(amount)}`,
  PaymentMissing: ({ invoice: number }) => `账单 ${number} 的付款未按时到账`,
  CreditAdjusted: ({ amount, note }) => `调整余额 ${format.money(amount)}：${note}`,
  StatementSent: ({ span }) => `发送 ${format.span(span)} 的对账单`,
  StatementSendingChosen: ({ every }) =>
    every === null ? "停止定期寄送对账单" : every === "monthly" ? "对账单改为每月寄送" : "对账单改为每季度寄送",
  CustomerDataExported: ({ parts }) =>
    `导出账户数据：${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `保存付款方式 ${label}`,
  PayMethodsArranged: ({ methods }) => `调整付款方式的扣款顺序：${format.list(methods)}`,
  ChargingChosen: () => "修改账单的自动扣款设置",
  PayMethodRemoved: ({ label }) => `删除付款方式 ${label}`,
  PayMethodChanged: ({ label }) => `修改付款方式 ${label}`,
  PayMethodLapsed: ({ label }) => `删除付款方式 ${label}：已无法扣款`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `客户对付款 ${payment} 中的 ${format.money(amount)} 提出争议（${reference}）`,
  DisputeChanged: ({ reference, state }) => `争议 ${reference}：${vocabulary.disputeState[state]}`,
  DeliveryChanged: ({ correction, invoice: number, state }) =>
    correction === null
      ? `通过 Peppol 发送的账单 ${number}：${vocabulary.deliveryState[state]}`
      : `通过 Peppol 发送的针对账单 ${number} 的${vocabulary.documentKind[correction.kind]} ${correction.number}：${vocabulary.deliveryState[state]}`,
  DisputeAnswered: ({ reference, isSubmitted }) =>
    isSubmitted ? `提交争议 ${reference} 的证据` : `撰写争议 ${reference} 的证据`,
  DisputeAccepted: ({ reference }) => `放弃争议 ${reference}`,
  OrderPlaced: ({ order }) => `提交订单 ${order}`,
  OrderAccepted: ({ order }) => `接受订单 ${order}`,
  OrderCancelled: ({ cause, order }) =>
    cause === undefined ? `取消订单 ${order}` : `取消订单 ${order}：${vocabulary.refusalReason[cause]}`,
  OrderMarkedFraud: ({ order }) => `将订单 ${order} 标记为欺诈`,
  OrderReopened: ({ order }) => `将订单 ${order} 恢复为待处理`,
  OrderNoted: ({ order }) => `修改订单 ${order} 的备注`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `移除订单 ${order} 的标签` : `给订单 ${order} 加上标签“${label}”`,
  OrderLabelsSaved: ({ labels }) =>
    Array.isReadonlyArrayEmpty(labels) ? "删除所有订单标签" : `修改订单标签：${format.list(labels)}`,
  OrderReferred: ({ order, affiliate }) => `将订单 ${order} 归于推广伙伴 ${affiliate}`,
  OrderNotReferred: ({ order }) => `移除订单 ${order} 的推广伙伴`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `撤销订单 ${order}，将账单 ${number} 中的 ${format.money(amount)} 转为余额`,
  ServiceEdited: ({ service }) => `修改服务 ${service}`,
  ServicePasswordShown: ({ service }) => `查看服务 ${service} 的密码`,
  ServiceFieldPasswordShown: ({ field, service }) => `查看服务 ${service} 的“${field}”中的密码`,
  MailboxMade: ({ service, address }) => `为服务 ${service} 创建邮箱 ${address}`,
  MailboxChanged: ({ service, address }) => `更改服务 ${service} 的邮箱 ${address}`,
  MailboxRemoved: ({ service, address }) => `删除服务 ${service} 的邮箱 ${address}`,
  SiteForwardsChanged: ({ service }) => `更改服务 ${service} 的邮件转发`,
  SiteBackupOrdered: ({ service }) => `开始备份服务 ${service}`,
  SiteBackupFailed: ({ service }) => `服务 ${service} 备份失败`,
  SiteRestoreOrdered: ({ madeAt, service }) => `开始从 ${format.moment(madeAt)}的备份恢复服务 ${service}`,
  SiteRestored: ({ madeAt, service }) => `已从 ${format.moment(madeAt)}的备份恢复服务 ${service}`,
  SiteRestoreFailed: ({ madeAt, service }) => `从 ${format.moment(madeAt)}的备份恢复服务 ${service} 失败`,
  UnmatchedMailChanged: ({ service }) => `更改服务 ${service} 未匹配地址邮件的处理方式`,
  AddressNamed: ({ address, name, service }) =>
    name === null
      ? `恢复服务 ${service} 的 ${address} 的默认反向解析`
      : `将服务 ${service} 的 ${address} 的反向解析设为 ${name}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `开通服务 ${service}`,
      suspend: `暂停服务 ${service}`,
      unsuspend: `恢复服务 ${service}`,
      terminate: `删除服务 ${service}`,
      change: `在控制面板变更服务 ${service} 的方案`,
      password: `修改服务 ${service} 的密码`,
      login: `登录服务 ${service} 的控制面板`,
      start: `启动服务 ${service} 的机器`,
      shutdown: `关闭服务 ${service} 的机器`,
      reboot: `重启服务 ${service} 的机器`,
      reinstall: `重装服务 ${service} 的机器`,
    })[action],
  ForwardConsentAsked: ({ to }) => `向 ${to} 征求邮件转发的同意`,
  ForwardConsentGiven: ({ by }) => `${by} 已同意邮件转发`,
  ForwardConsentDeclined: ({ by }) => `${by} 已拒绝邮件转发`,
  PassGiven: ({ service, to, until }) => `向 ${to} 发送 ${service} 控制面板的链接，有效期至 ${format.moment(until)}`,
  PassWithdrawn: ({ service, to }) => `取消 ${to} 对 ${service} 控制面板的临时登录`,
  PassUsed: ({ by, service }) => `使用发给 ${by} 的链接登录 ${service} 的控制面板`,
  CancellationRequested: ({ endsOn, service }) => `将服务 ${service} 的终止日期设为 ${format.day(endsOn)}`,
  CancellationDismissed: ({ service }) => `撤销服务 ${service} 的取消申请`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `取消服务 ${service} 的用量上限`
      : `将服务 ${service} 的用量费用上限设为每月 ${format.money(limit)}`,
  UsageReported: ({ service }) => `上报服务 ${service} 的用量`,
  DueDayMoved: ({ service, due }) => `为服务 ${service} 开具截至新到期日 ${format.day(due)} 的账单`,
  UpgradeApplied: ({ service }) => `变更服务 ${service} 的方案`,
  ChangePlanned: ({ service, startsOn }) => `计划自 ${format.day(startsOn)} 起变更服务 ${service} 的方案`,
  ChangeWithdrawn: ({ service }) => `撤回服务 ${service} 的变更`,
  ServiceTakenOver: ({ service }) => `从服务器接管服务 ${service}`,
  ServiceLost: ({ service }) => `结束服务 ${service}：服务器上没有其账户`,
  ServiceCorrected: ({ service }) => `按服务器信息更正服务 ${service}`,
  ServiceEntered: ({ service }) => `手动录入服务 ${service}`,
  ServiceHandedOver: ({ service, from, to }) => `将服务 ${service} 从 ${from} 转移至 ${to}`,
  PricesChanged: ({ of, count, day }) =>
    `安排 ${format.number(count)} 个${of === "Services" ? "服务" : "域名"}自 ${format.day(day)} 起的新价格`,
  PriceChangeWithdrawn: ({ of, count, day }) =>
    `撤回 ${format.number(count)} 个${of === "Services" ? "服务" : "域名"}自 ${format.day(day)} 起的新价格`,
  DomainEdited: ({ domain }) => `修改域名 ${format.host(domain)}`,
  TransferPrepared: ({ domain }) => `填写了域名 ${format.host(domain)} 的转移码`,
  DomainEntered: ({ domain }) => `手动录入域名 ${format.host(domain)}`,
  DomainHandedOver: ({ domain, from, to }) => `将域名 ${format.host(domain)} 从 ${from} 转移至 ${to}`,
  DomainOffered: ({ domain, to, until }) => `向 ${to} 移交域名 ${format.host(domain)}，接受期限 ${format.day(until)}`,
  DomainOfferWithdrawn: ({ domain, to }) => `取消向 ${to} 移交域名 ${format.host(domain)}`,
  DomainOfferDeclined: ({ domain, to }) => `拒绝接受域名 ${format.host(domain)} 的移交：${to}`,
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
      contacts: `修改域名 ${format.host(domain)} 的联系信息`,
      verification: `要求域名 ${format.host(domain)} 的注册人验证电子邮箱`,
      records: `修改域名 ${format.host(domain)} 的 DNS 记录`,
      forwards: `修改域名 ${format.host(domain)} 的邮件转发`,
      idProtection: `设置域名 ${format.host(domain)} 的注册信息保护`,
      hosts: `更改域名 ${format.host(domain)} 下的域名服务器`,
      sign: `开启 ${format.host(domain)} 的 DNSSEC`,
      unsign: `关闭 ${format.host(domain)} 的 DNSSEC`,
      release: `将域名 ${format.host(domain)} 移交给其他注册商`,
      removal: `申请删除域名 ${format.host(domain)}`,
    })[action],
  ZoneChanged: ({ domain, ...change }) => {
    const { named, way } = outlineOf(change);
    const what = listed(format, named);
    return {
      added: `新建域名 ${format.host(domain)} 的 DNS 记录：${what}`,
      removed: `删除域名 ${format.host(domain)} 的 DNS 记录：${what}`,
      changed: `修改域名 ${format.host(domain)} 的 DNS 记录：${what}`,
    }[way];
  },
  AutoRenewChanged: ({ domain, on }) => `${on ? "开启" : "关闭"}域名 ${format.host(domain)} 的自动续费`,
  DomainExtraOrdered: ({ domain, extra }) => `为域名 ${format.host(domain)} 订购“${vocabulary.domainExtra[extra]}”`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `域名 ${format.host(domain)} 的“${vocabulary.domainExtra[extra]}”将于 ${format.day(endsOn)} 结束`,
  DomainsDiffer: ({ domains }) => `发现与注册商的差异：${format.number(domains)} 个域名`,
  AffiliateJoined: () => "加入推广计划",
  AffiliateCodeChanged: ({ from, to }) => `将推广代码从 ${from} 改为 ${to}`,
  PayoutRequested: ({ account, amount, kind }) =>
    `申请提取 ${format.money(amount)} 至银行账户 ${account.ending}（${vocabulary.payoutSource[kind]}）`,
  PayoutWithdrawn: ({ amount }) => `撤回提取 ${format.money(amount)} 的申请`,
  PayoutDeclined: ({ amount, reason }) => `拒绝提取 ${format.money(amount)}：${reason}`,
  CommissionPaid: ({ amount }) => `将佣金 ${format.money(amount)} 转为余额`,
  CommissionApproved: ({ amount }) => `批准佣金 ${format.money(amount)}`,
  CommissionReversed: ({ amount }) => `撤销佣金 ${format.money(amount)}`,
  CommissionSettled: ({ amount, reference }) => `登记佣金 ${format.money(amount)} 的支付（${reference}）`,
  BillableAdded: ({ billable }) => `添加待计费项目“${billable}”`,
  BillableEdited: ({ billable, cost }) =>
    cost === null
      ? `修改待计费项目“${billable}”`
      : `修改待计费项目“${billable}”：${format.money(cost.before)} → ${format.money(cost.after)}`,
  BillableStopped: ({ billable }) => `停止待计费项目“${billable}”`,
  BillableDeleted: ({ billable }) => `删除待计费项目“${billable}”`,
  QuoteDelivered: ({ quote }) => `发送报价单 ${quote}`,
  QuoteMade: ({ quote, recipient, until }) =>
    recipient === null
      ? `为账户所有者生成了报价单 ${quote}，有效期至 ${format.day(until)}`
      : `已将报价单 ${quote} 发送至 ${recipient}，有效期至 ${format.day(until)}`,
  QuoteMessaged: ({ quote }) => `就报价单 ${quote} 留言`,
  QuoteChangeRequested: ({ quote }) => `申请修改报价单 ${quote}`,
  QuoteRenewalRequested: ({ quote }) => `重新申请报价单 ${quote}`,
  QuoteAccepted: ({ quote, invoice: number }) => `接受报价单 ${quote}，生成账单 ${number}`,
  QuoteDeclined: ({ quote }) => `拒绝报价单 ${quote}`,
  CampaignMoved: ({ name, status }) => `邮件活动“${name}”：${vocabulary.campaignStatus[status]}`,
  QuoteHeld: ({ quote }) => `搁置报价单 ${quote}`,
  QuoteWithdrawn: ({ quote }) => `撤回报价单 ${quote}`,
  ProjectCreated: ({ project }) => `创建项目“${project}”`,
  ProjectEdited: ({ changes, project }) =>
    `修改项目“${project}”：${Array.join(Array.map(changes, projectChanged), "；")}`,
  ProjectDeleted: ({ project }) => `删除项目“${project}”`,
  TaskAdded: ({ project, projectTask: task }) => `为项目“${project}”添加任务“${task}”`,
  TaskEdited: ({ project, projectTask: task }) => `修改项目“${project}”的任务“${task}”`,
  TaskDone: ({ project, projectTask: task }) => `将项目“${project}”的任务“${task}”标记为已完成`,
  TaskReopened: ({ project, projectTask: task }) => `将项目“${project}”的任务“${task}”标记为未完成`,
  TaskRemoved: ({ project, projectTask: task }) => `删除项目“${project}”的任务“${task}”`,
  TasksArranged: ({ project }) => `重新排列项目“${project}”的任务`,
  TaskListTaken: ({ list, project }) => `将任务清单“${list}”中的任务添加到项目“${project}”`,
  TimerStarted: ({ project }) => `在项目“${project}”中启动计时器`,
  TimerStopped: ({ minutes, project }) => `在项目“${project}”中停止计时器，历时 ${format.minutes(minutes)}`,
  TimeEntered: ({ minutes, project }) => `为项目“${project}”录入 ${format.minutes(minutes)} 工时`,
  TimeEdited: ({ project }) => `修改项目“${project}”的工时`,
  TimeRemoved: ({ project }) => `删除项目“${project}”的工时`,
  TimeBilled: ({ amount, minutes, project }) =>
    `将项目“${project}”的 ${format.minutes(minutes)} 工时计费，金额 ${format.money(amount)}`,
  ProjectFileAdded: ({ file, project }) => `为项目“${project}”添加 ${file}`,
  ProjectFileRemoved: ({ file, project }) => `从项目“${project}”中删除 ${file}`,
  ProjectNoted: ({ project }) => `在项目“${project}”中给员工留言`,
  ProjectMessaged: ({ project }) => `在项目“${project}”中给客户留言`,
  ProjectAnswered: ({ project }) => `在项目“${project}”中留言`,
  TaskConfirmed: ({ project, projectTask: task }) => `确认项目“${project}”的任务“${task}”`,
  TaskReturned: ({ project, projectTask: task }) => `退回项目“${project}”的任务“${task}”`,
  ProjectTicketLinked: ({ project, ticket }) => `将工单 ${ticket} 关联到项目“${project}”`,
  ProjectTicketUnlinked: ({ project, ticket }) => `解除工单 ${ticket} 与项目“${project}”的关联`,
  ProjectInvoiceLinked: ({ invoice: number, project }) => `将账单 ${number} 关联到项目“${project}”`,
  ProjectInvoiceUnlinked: ({ invoice: number, project }) => `解除账单 ${number} 与项目“${project}”的关联`,
  MessageSent: ({ subject, customers }) => `向 ${format.number(customers)} 位客户发送消息“${subject}”`,
  TicketOpened: ({ ticket }) => `提交工单 ${ticket}`,
  TicketReplied: ({ ticket }) => `回复工单 ${ticket}`,
  TicketNoted: ({ ticket }) => `为工单 ${ticket} 添加内部备注`,
  TicketMailAdmitted: ({ sender, ticket }) => `接受工单 ${ticket} 中来自 ${sender} 的邮件`,
  TicketMailDismissed: ({ sender, ticket }) => `拒绝工单 ${ticket} 中来自 ${sender} 的邮件`,
  TicketEdited: ({ ticket, changes }) => `修改工单 ${ticket}：${Array.join(Array.map(changes, changed), "；")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `修改工单 ${ticket} 的${format.list(Array.map(fields, (name) => `“${name}”`))}`,
  TicketFieldPasswordShown: ({ field, ticket }) => `查看工单 ${ticket} 的“${field}”中的密码`,
  TicketDeleted: ({ ticket }) => `删除工单 ${ticket}`,
  TicketsMerged: ({ ticket, merged }) => `将工单 ${format.list(merged)} 合并到工单 ${ticket}`,
  TicketSplit: ({ ticket, into }) => `将工单 ${ticket} 的部分消息拆分为新工单 ${into}`,
  TicketRedacted: ({ ticket }) => `抹去工单 ${ticket} 中的内容`,
  TicketMessageDeleted: ({ ticket }) => `删除工单 ${ticket} 中的一条消息`,
  TicketRuled: ({ rule, ticket }) => `对工单 ${ticket} 应用规则“${rule}”`,
  TicketPlanned: ({ ticket }) => `为工单 ${ticket} 安排计划操作`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `执行工单 ${ticket} 的计划操作`,
      dropped: `取消工单 ${ticket} 的计划操作`,
      failed: `工单 ${ticket} 的计划操作失败`,
    })[state],
  TicketJudged: ({ ticket }) => `评价工单 ${ticket} 的支持`,
  TicketLinkSent: ({ ticket }) => `发送工单 ${ticket} 的新链接`,
  TicketsClaimed: ({ tickets }) => `接管开户前的工单：${format.list(tickets)}`,
  TicketClosed: ({ ticket }) => `关闭工单 ${ticket}`,
  TicketReopened: ({ ticket }) => `重新打开工单 ${ticket}`,
  AccountCreated: () => "创建账户",
  AccountClosed: () => "关闭账户",
  ClosurePlanned: ({ closesOn, erasesOn }) =>
    erasesOn === null
      ? `定于 ${format.day(closesOn)} 关闭账户`
      : `定于 ${format.day(closesOn)} 关闭账户，${format.day(erasesOn)} 清除资料`,
  ClosureWithdrawn: () => "取消关闭账户的安排",
  ErasurePlanned: ({ day }) => (day === null ? "取消清除客户资料的日期" : `定于 ${format.day(day)} 清除客户资料`),
  CustomerErased: () => "清除客户资料；保留账务记录",
  CustomersMerged: ({ from }) => `将账户 ${from} 合并到此账户`,
  CustomersSplit: ({ from }) => `已与账户 ${from} 重新拆分`,
  DuplicateIgnored: () => "标记为与另一账户不是同一客户",
  DuplicateRestored: () => "重新列为另一账户的疑似重复",
  AccountMarked: ({ status }) => ({ active: "将客户标记为正常", inactive: "将客户标记为未使用" })[status],
  AccountEntered: () => "切换到此账户",
  AccountJoined: () => "接受加入账户的邀请",
  AccountLeft: () => "退出账户",
  InvitationDeclined: ({ name }) => `拒绝加入账户的邀请：${name}`,
  InvitationWanted: ({ name }) => `申请新的邀请：${name}`,
  PermissionsRequested: ({ name, permissions }) => `${name} 申请权限：${allowed(format, permissions)}`,
  PermissionsGranted: ({ name, permissions, until }) =>
    until === null
      ? `授予 ${name} 权限：${allowed(format, permissions)}`
      : `授予 ${name} 权限（至 ${format.instant(until)}）：${allowed(format, permissions)}`,
  PermissionsDeclined: ({ name }) => `拒绝 ${name} 的权限申请`,
  PermissionsEnded: ({ name }) => `结束 ${name} 的临时权限`,
  AccountOffered: ({ name, until }) => `向 ${name} 发起账户转让，接受期限 ${format.day(until)}`,
  OfferWithdrawn: ({ name }) => `取消向 ${name} 转让账户`,
  OfferDeclined: ({ name }) => `拒绝接受账户转让：${name}`,
  OwnerChanged: ({ owner }) => `将账户转让给 ${owner}`,
  ProfileChanged: ({ parts }) =>
    parts === undefined
      ? "修改账户资料"
      : `修改账户资料：${format.list(Array.map(parts, (part) => vocabulary.profileField[part]))}`,
  TermChanged: ({ on, term }) => (on ? `约定：${vocabulary.term[term]}` : `取消约定：${vocabulary.term[term]}`),
  GroupChanged: ({ group }) => (group === null ? "将客户移出客户组" : `将客户加入客户组“${group}”`),
  FieldPasswordShown: ({ field }) => `查看“${field}”中的密码`,
  PayerChanged: ({ payer }) => (payer === null ? "账单抬头改回客户" : `账单抬头改为 ${payer}`),
  MailsChosen: () => "修改要接收的邮件",
  CreditUseChosen: ({ isAutomatic }) => (isAutomatic ? "新账单自动使用余额" : "新账单不再自动使用余额"),
  ReceivingChosen: () => "修改账单的接收方式",
  ConsentGiven: ({ choice, words }) => {
    const said = choice === "all" ? "同意接收新闻与优惠" : "同意每季度接收一封新闻与优惠";
    return words === null ? said : `${said}：“${words}”`;
  },
  ConsentWithdrawn: () => "撤回接收新闻与优惠的同意",
  EmailChanged: ({ email }) => `将电子邮箱改为 ${email}`,
  EmailChangeRequested: ({ email }) => `申请将电子邮箱改为 ${email}`,
  EmailRestored: ({ email }) => `撤回更换，电子邮箱恢复为 ${email}`,
  EmailVerified: () => "验证电子邮箱",
  TaxIdConfirmed: ({ taxId }) => `税务机关确认税号 ${taxId} 有效`,
  TaxIdUnknown: ({ taxId }) => `税务机关查无税号 ${taxId}`,
  PasswordChanged: () => "修改密码",
  PasswordRemoved: () => "移除密码",
  MailCodesAllowed: () => "开启邮件验证码登录",
  MailCodesForbidden: () => "关闭邮件验证码登录",
  SignInNoticesChosen: ({ notices }) => `选择登录相关邮件：${noticed(format, notices)}`,
  PersonConfirmed: () => "再次验证身份",
  PasswordResetRequested: () => "申请重置密码",
  TotpEnabled: () => "设置身份验证器",
  TotpDisabled: () => "移除身份验证器",
  PasskeyAdded: ({ name }) => `添加通行密钥 ${name}`,
  PasskeyRemoved: ({ name }) => `删除通行密钥 ${name}`,
  RecoveryCodesRenewed: () => "生成新的恢复码",
  RecoveryCodeUsed: () => "使用恢复码",
  SecondStepsRemoved: () => "取消两步验证",
  LetIn: ({ device: from }) => `由其他设备放行：${device(from)}`,
  LetInRefused: ({ device: from }) => `拒绝放行：${device(from)}`,
  SecondStepsEnding: ({ reason }) => `已安排取消两步验证：${reason}`,
  SecondStepsKept: () => "保留两步验证",
  SignedIn: ({ device: from, ways }) => `登录：${device(from)}${signedInWith(format, ways)}`,
  SignInFailed: ({ device: from, guessed }) => `登录失败：${device(from)}（${vocabulary.guessed[guessed]}）`,
  SessionsEnded: ({ name, sessions }) => `已让 ${name} 在 ${format.number(sessions)} 处退出登录`,
  EntryLinkMade: ({ name }) => `为 ${name} 创建登录链接`,
  PhonePinMade: () => "生成电话 PIN 码",
  IdentityConnected: ({ name }) => `关联 ${name} 账户`,
  IdentityDisconnected: ({ name }) => `解除 ${name} 账户的关联`,
  ApplicationAllowed: ({ name }) => `授权应用 ${name}`,
  ApplicationWithdrawn: ({ name }) => `撤销对 ${name} 的授权`,
  ApplicationSecretRenewed: ({ name }) => `重新生成 ${name} 的密钥`,
  ApiKeyReplaced: ({ name, until }) => `更换 API 密钥 ${name}，旧密钥有效期至 ${format.day(until)}`,
  SecretReplaced: ({ name, secret }) => `更换 ${name} 的“${secret}”`,
  SigningKeyReplaced: () => "更换应用签名密钥",
  CalendarShared: () => "创建日历的 iCal 地址",
  CalendarUnshared: () => "撤销日历的 iCal 地址",
  ColleagueLeft: ({ name }) => `禁用管理员 ${name}`,
  SiteClosingPlanned: ({ endsAt, startsAt }) =>
    endsAt === null
      ? `计划自 ${format.instant(startsAt)} 起关闭页面`
      : `计划关闭页面：${format.instants({ from: startsAt, until: endsAt })}`,
  SiteClosingDropped: ({ startsAt }) => `取消原定 ${format.instant(startsAt)} 的页面关闭`,
  SiteOpened: () => "向客户开放页面",
  ColleagueLeaving: ({ at, name }) => `计划于 ${format.instant(at)}禁用管理员 ${name}`,
  ColleagueStays: ({ name }) => `取消禁用管理员 ${name}的计划`,
  ColleagueReturned: ({ name }) => `启用管理员 ${name}`,
  AccessRequested: () => "申请更多权限",
  AccessDeclined: ({ name }) => `拒绝管理员 ${name}的权限申请`,
  LookedAsRole: ({ name }) => `以角色 ${name}查看后台`,
  PhonePinCompared: ({ isRight }) => (isRight ? "电话 PIN 码正确" : "电话 PIN 码错误"),
  PhoneCodeSent: () => "已发送通话验证码",
  PhoneCodeHeard: () => "通话验证码正确",
  EntryLinksAllowed: ({ on }) => (on ? "允许登录链接" : "不再允许登录链接"),
  SignInServiceSwitched: ({ on, service }) => (on ? `启用 ${service} 登录` : `停用 ${service} 登录`),
  MailsSwitched: ({ on }) => (on ? "恢复邮件发送" : "停止邮件发送"),
  MailReturned: ({ reason, recipient }) => `发往 ${recipient} 的邮件被退回：${reason}`,
  VisitorBlocked: ({ network }) => `暂时禁止从 ${network} 登录员工后台：失败次数过多`,
  ErrandBegun: ({ as, mayChange, minutes, reason }) => {
    const errand = `以 ${as} 的身份打开账户（${format.minutes(minutes)}，${mayChange ? "可编辑" : "只读"}）`;
    return reason === "" ? errand : `${errand}：${reason}`;
  },
  TodoAdded: ({ todo }) => `添加待办事项“${todo}”`,
  TodoEdited: ({ todo }) => `修改待办事项“${todo}”`,
  TodoHanded: ({ from, to, todo }) => {
    if (to === null) return from === null ? `取消待办事项“${todo}”的负责人` : `取消由 ${from} 负责的待办事项“${todo}”`;
    return from === null ? `将待办事项“${todo}”分配给 ${to}` : `将待办事项“${todo}”从 ${from} 转交给 ${to}`;
  },
  TodoDone: ({ todo }) => `将待办事项“${todo}”标记为已完成`,
  TodoReopened: ({ todo }) => `将待办事项“${todo}”标记为未完成`,
  TodoStepDone: ({ step, todo }) => `将待办事项“${todo}”的步骤“${step}”标记为已完成`,
  TodoStepReopened: ({ step, todo }) => `将待办事项“${todo}”的步骤“${step}”标记为未完成`,
  TodoRemoved: ({ todo }) => `删除待办事项“${todo}”`,
  RecordSaved: ({ record, name }) => `保存${records[record]} ${name}`,
  IssueTold: ({ name, status }) => `网络事件“${name}”：${vocabulary.issueStatus[status]}`,
  FollowingChanged: () => "更改网络通知设置",
  NameWatched: ({ domain }) => `开启域名 ${format.host(domain)} 的可注册通知`,
  NameUnwatched: ({ domain }) => `关闭域名 ${format.host(domain)} 的可注册通知`,
  WatchedNameFree: ({ domain }) => `关注的域名 ${format.host(domain)} 可注册`,
  StockAwaited: ({ name, quantity }) => `登记到货通知：${format.number(quantity)} × ${name}`,
  StockForgone: ({ name }) => `取消到货登记：${name}`,
  StockKept: ({ name, quantity, until }) =>
    `为登记者保留至 ${format.instant(until)}：${format.number(quantity)} × ${name}`,
  StockReleased: ({ name, quantity }) => `为登记者的保留已到期：${format.number(quantity)} × ${name}`,
  IssueFollowed: ({ name }) => `订阅网络事件“${name}”`,
  IssueUnfollowed: ({ name }) => `退订网络事件“${name}”`,
  FollowerAdded: () => "访客已订阅网络状态",
  FollowerRemoved: () => "访客已退订网络状态",
  ServerSilent: ({ checks, name }) => `服务器 ${name} 无响应：${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `服务器 ${name} 恢复响应：${asked(format, checks)}`,
  ServerEntered: ({ name }) => `登录服务器 ${name} 的控制面板`,
  CertificateTrusted: ({ fingerprint, name }) => `信任服务器 ${name} 的证书 ${fingerprint}`,
  RecordDeleted: ({ record, name }) => `删除${records[record]} ${name}`,
  TextReworded: ({ language, text }) => `修改页面文字（${endonyms[language]}）：${text}`,
  ArticleSaved: ({ name }) => `保存帮助文章“${name}”`,
  ArticleWritten: ({ language, name }) => `编写帮助文章“${name}”（${endonyms[language]}）`,
  ArticlePublished: ({ languages, name }) =>
    `发布帮助文章“${name}”（${format.list(Array.map(languages, (language) => endonyms[language]))}）`,
  TranslationRemoved: ({ language, name }) => `删除帮助文章“${name}”的译文（${endonyms[language]}）`,
  RecordsArranged: ({ record }) => `调整顺序：${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) => `批量创建了 ${format.number(count)} 个以 ${prefix} 开头的优惠码`,
  ProductTried: ({ name, server }) => `在 ${server} 上试开通 ${name}`,
  CostsChanged: ({ registrar, extensions }) => `${registrar} 调整了 ${format.number(extensions)} 个后缀的成本`,
  PricesAdopted: ({ extensions }) => `按成本计算 ${format.number(extensions)} 个后缀的价格`,
  ExtensionsChanged: ({ extensions }) => `批量修改 ${format.number(extensions)} 个域名后缀`,
  UnionRulesAdded: ({ rules }) => `为欧盟添加 ${format.number(rules)} 条税务规则`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `采用欧洲中央银行 ${format.day(day)} 的汇率；价格随之调整`
      : `采用欧洲中央银行 ${format.day(day)} 的汇率`,
  TaxRateChanged: ({ before, country, rate }) =>
    `${format.country(country)}的税率由 ${format.rate(before)} 变为 ${format.rate(rate)}`,
  JobFailed: ({ task, subject }) => `任务失败：${vocabulary.task[task]}${subject === "" ? "" : `（${subject}）`}`,
  JobRetried: ({ task, subject }) => `重试失败的任务：${vocabulary.task[task]}（${subject}）`,
  WorkAssigned: ({ from, kind, subject, to }) => {
    const work = `${vocabulary.queueKind[kind]}（${subject}）`;
    if (to === null) return from === null ? `取消了工作的负责人：${work}` : `取消由 ${from} 负责的工作：${work}`;
    return from === null ? `将工作分配给 ${to}：${work}` : `将工作从 ${from} 转交给 ${to}：${work}`;
  },
  WorkScheduled: ({ dueOn, kind, subject }) =>
    dueOn === null
      ? `取消了工作的截止日期：${vocabulary.queueKind[kind]}（${subject}）`
      : `将工作的截止日期设为 ${format.day(dueOn)}：${vocabulary.queueKind[kind]}（${subject}）`,
  JobDismissed: ({ task, subject }) => `放弃失败的任务：${vocabulary.task[task]}（${subject}）`,
  TaskPostponed: ({ name, note, task, until }) => {
    const what = `${vocabulary.scheduledTask[task]}，${name}${note === "" ? "" : `：${note}`}`;
    return until === null ? `跳过一次：${what}` : `推迟到 ${format.day(until)}：${what}`;
  },
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null ? "手动启动每日任务" : `手动启动部分每日任务：${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `通过通知 ${hook} 发送测试`,
  ReportsSent: ({ reports }) => `已发送报表：${reports}`,
  BooksHandedOver: ({ entries, month }) => `已交出${format.month(month)}的账簿：${format.number(entries)} 条分录`,
  BooksTakenBack: ({ month }) => `已撤销交出${format.month(month)}的账簿`,
  DailyWorkDone: ({ failures, tasks }) => {
    if (tasks === null) return failures === 0 ? "完成每日任务" : `完成每日任务，其中 ${format.number(failures)} 项失败`;
    return failures === 0
      ? `完成部分每日任务：${dailyTasks(format, tasks)}`
      : `完成部分每日任务，其中 ${format.number(failures)} 项失败：${dailyTasks(format, tasks)}`;
  },
  HostedLooksOrdered: ({ services }) => `重新检查 ${format.number(services)} 个托管服务的域名`,
  FileHomeChanged: ({ fileKind, store }) =>
    `更改文件的存放位置：${vocabulary.fileKind[fileKind]} → ${store ?? "本服务器"}`,
  FilesMoved: ({ fileKind, files }) => `移动 ${format.number(files)} 个文件：${vocabulary.fileKind[fileKind]}`,
  BackupsPlanned: ({ keepDays, where }) =>
    where === null ? "关闭每日备份" : `每日备份保存到 ${where}，保留 ${format.number(keepDays)} 天`,
  BackupKeyMade: () => "创建备份服务器的新密钥",
  BackupMade: ({ name, size }) => `创建备份 ${name}（${format.fileSize(size)}）`,
  BackupTaken: ({ name }) => `下载备份 ${name}`,
  ImportDone: ({ added, source }) => `从 ${source} 导入了 ${format.number(added)} 条记录`,
  VersionChanged: ({ backup, from, to }) =>
    from === null
      ? `更新 wsctl ${to} 的插件；更新前的备份：${backup}`
      : `将 wsctl 从 ${from} 更新到 ${to}；更新前的备份：${backup}`,
  NoteAdded: ({ sticky }) => (sticky ? "添加置顶备注" : "添加备注"),
  NoteEdited: ({ sticky }) => (sticky ? "修改置顶备注" : "修改备注"),
  NoteRemoved: () => "删除备注",
  AccountFileAdded: ({ shared, title }) => (shared ? `与客户共享文件“${title}”` : `添加文件“${title}”`),
  AccountFileChanged: ({ shared, title }) =>
    shared ? `修改客户可见的文件“${title}”` : `修改仅员工可见的文件“${title}”`,
  AccountFileRemoved: ({ title }) => `删除文件“${title}”`,
  TicketFeeProposed: ({ amount, description, ticket }) =>
    `在工单 ${ticket} 中提出“${description}”，${format.money(amount)}`,
  TicketFeeAccepted: ({ amount, description, ticket }) =>
    `接受工单 ${ticket} 中的“${description}”，${format.money(amount)}`,
  TicketFeeDeclined: ({ amount, description, ticket }) =>
    `拒绝工单 ${ticket} 中的“${description}”，${format.money(amount)}`,
  TicketFeeWithdrawn: ({ amount, description, ticket }) =>
    `撤回工单 ${ticket} 中的“${description}”，${format.money(amount)}`,
  ProjectAgreed: ({ amount, project }) => `为项目“${project}”约定 ${format.money(amount)}`,
  ProjectPriceBilled: ({ amount, project }) => `将项目“${project}”计费，金额 ${format.money(amount)}`,
  TicketBilled: ({ amount, description, ticket }) =>
    `在工单 ${ticket} 中为“${description}”计费 ${format.money(amount)}`,
});

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "第一个域名服务器的前缀",
  secondPrefix: "第二个域名服务器的前缀",
  prefixHint: "ns1 → ns1.example.com",
};

export const installation: Messages["installation"] = {
  full: "完全访问权限",
  support: "技术支持",
  billing: "账单与付款",
  onHold: "搁置",
  inProgress: "处理中",
  notSetUp: "wsctl 尚未设置；设置链接见服务器的输出",
};

export const event: Messages["event"] = {
  customer: "客户",
  subject: "主题",
  department: "部门",
  assignee: "负责人",
  product: "产品",
  domain: "域名",
  total: "总额",
  status: "状态",
  open: "在 wsctl 中打开",
};

export const objection: Messages["objection"] = {
  fact: (name, value) => `${name}：${value}`,
  subject: (number) => `账单 ${number} 更正`,
  kind: "类型",
  expected: "应付金额",
};

export const handWork: Messages["handWork"] = {
  subject: (action, service) =>
    ({
      create: `待开通：${service}`,
      suspend: `待暂停：${service}`,
      unsuspend: `待恢复：${service}`,
      terminate: `待删除：${service}`,
      change: `待变更：${service}`,
    })[action],
  note: "无控制面板；服务器上未做任何更改",
};
