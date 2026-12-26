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
  browser === null || system === null ? (browser ?? system ?? "未知裝置") : `${system} 上的 ${browser}`;

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `${company} – 帳單 ${number}`,
  keeping: (company) => `${company} – 付款方式`,
  onward: "前往付款平台",
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what}（${period}）`,
  worked: (what, hours, rate) => `${what}（${hours} 小時 × ${rate}）`,
  projectTask: (project, task) => `${project}：${task}`,
  option: (name, choice) => `${name}：${choice}`,
  setupFee: (name) => `${name} – 開通費`,
  unused: (name) => `${name}，未使用的天數`,
  promotion: (code, name) => `優惠碼 ${code} – ${name}`,
  registration: (domain, n) => `註冊網域 ${domain}，${n.text} 年`,
  transfer: (domain, n) => `轉入網域 ${domain}，延長 ${n.text} 年`,
  renewal: (domain, n) => `續費網域 ${domain}，${n.text} 年`,
  forYears: {
    register: (n) => `註冊，${n.text} 年`,
    transfer: (n) => `轉入，延長 ${n.text} 年`,
  },
  change: (from, to) => `由 ${from} 變更為 ${to}`,
  changedOptions: (name) => `變更 ${name} 的選項`,
  priceThen: (price, cycle) => `之後的價格：${price}，${cycle}`,
  serviceGoesOn: (name) => `${name} 續費`,
  domainGoesOn: "續費",
  usage: (metric, what) => `${metric}：${what}`,
  used: {
    average: (used, included) => `每日平均：${used}${included === null ? "" : `，已包含：${included}`}`,
    sum: (used, included) => `用量：${used}${included === null ? "" : `，已包含：${included}`}`,
  },
  charged: (quantity, price, part, amount) =>
    `${quantity} × ${price}${part === null ? "" : ` × 當月的 ${part}`} = ${amount}`,
  quote: (number, subject) => `報價單 ${number}：${subject}`,
  deposit: (share, what) => `預付款（${share}）：${what}`,
  rest: (share, what) => `餘款（${share}）：${what}`,
  lateFee: "逾期付款費用",
  late: {
    grace: (domain) => `${domain} 逾期續費的費用`,
    redemption: (domain) => `${domain} 的贖回費用`,
  },
  funds: "帳戶餘額儲值",
  refunded: "付款已退還",
  withdrawn: "帳單已取消",
  replaced: "已由另一張帳單替換",
  taxIdConfirmed: "增值稅號已確認，適用反向徵收",
  paidLate: "付款逾期",
  neverPaid: "未付款",
  waived: "餘額免付",
  serviceEnds: "服務不再繼續",
  handedOver: "已轉移給其他客戶",
  paused: "服務暫停期間不計費",
  notRenewed: "網域不再續費",
  extraEnds: "網域附加服務已結束",
  changeWithdrawn: "變更已撤回",
  orderWithdrawn: "訂單已取消",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "逾期未付款",
  WithParent: () => "所屬服務已暫停",
  Limit: () => "已達到本月用量上限",
  Staff: ({ note }) => (note === "" ? "員工決定" : note),
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `用於支付帳單 ${number}`,
  Overpaid: ({ invoice: number }) => `帳單 ${number} 的溢付款項`,
  FundsAdded: ({ invoice: number }) => `透過帳單 ${number} 儲值`,
  Received: ({ payment }) => `付款 ${payment}`,
  PaidOut: ({ payment }) => `出款 ${payment}`,
  InvoiceCancelled: ({ invoice: number }) => `帳單 ${number} 取消後退回`,
  InvoiceReduced: ({ invoice: number }) => `帳單 ${number} 減額後退回`,
  PaymentCredited: ({ payment }) => `付款 ${payment} 退至餘額`,
  OrderWithdrawn: ({ order }) => `已撤銷訂單 ${order} 的付款`,
  RefundTaken: ({ refund }) => `隨退款 ${refund} 扣回`,
  PaymentStruck: ({ payment }) => `付款 ${payment} 已從帳目中撤銷`,
  WrittenOff: ({ refund }) => `沖銷：退款 ${refund} 中含有已使用的餘額`,
  Downgraded: ({ service }) => `${service} 未使用的時間`,
  Commission: () => "推廣佣金",
  PayoutRequested: () => "提取至銀行帳戶",
  PayoutReturned: () => "提取未完成",
  Imported: () => "從原有系統轉入",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

/** The same for a project. */
const projectChanged = ({ field, from, to }: ProjectChange): string =>
  `${vocabulary.projectField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  admin: "管理員",
  affiliate: "推廣帳戶",
  announcement: "公告",
  apiKey: "API 金鑰",
  article: "文章",
  block: "封鎖規則",
  trustedNetwork: "允許的網路",
  identity_provider: "登入服務",
  captcha: "防機器人保護",
  application: "應用程式",
  accessPoint: "Peppol 存取點",
  authority: "稅務機關",
  staffNote: "便箋",
  calendarEvent: "行程",
  campaign: "郵件活動",
  cannedReply: "預設回覆",
  category: "分類",
  contact: "聯絡人",
  currency: "貨幣",
  customer: "客戶",
  customerGroup: "客戶群組",
  department: "部門",
  dispatch: "定期寄送",
  domain: "網域",
  followUp: "後續郵件",
  extensionCategory: "後綴分類",
  field: "自訂欄位",
  download: "下載檔案",
  export: "匯出",
  gateway: "付款平台",
  hook: "通知",
  mailAccount: "郵件帳戶",
  mailFilter: "郵件篩選條件",
  networkIssue: "網路事件",
  optionGroup: "選項群組",
  order: "訂單",
  plugin: "擴充功能",
  picture: "圖片",
  product: "產品",
  productGroup: "產品群組",
  projectStatus: "專案狀態",
  promotion: "優惠",
  quote: "報價單",
  registrar: "註冊商",
  role: "角色",
  savedView: "檢視",
  server: "伺服器",
  serverGroup: "伺服器群組",
  service: "服務",
  store: "儲存桶",
  settings: "設定",
  taskList: "任務清單",
  taxRule: "稅務規則",
  template: "郵件範本",
  ticketRule: "工單規則",
  ticketStatus: "工單狀態",
  tld: "網域後綴",
  user: "使用者",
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
  Array.isReadonlyArrayEmpty(notices) ? "無" : list(Array.map(notices, (notice) => vocabulary.signInNotice[notice]));

const allowed = (format: Format, permissions: ReadonlyArray<ContactPermission>) =>
  format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]));

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `建立帳單草稿，金額 ${format.money(total)}`,
  DraftDeleted: ({ total }) => `刪除帳單草稿，金額 ${format.money(total)}`,
  DraftEdited: () => "修改帳單草稿",
  DraftCancelled: () => "取消帳單草稿",
  InvoiceCreated: ({ invoice: number, total }) => `建立帳單 ${number}，金額 ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `開立帳單 ${number}`,
  InvoiceEdited: ({ invoice: number }) => `修改帳單 ${number}`,
  InvoiceReduced: ({ invoice: number }) => `移除帳單 ${number} 中的部分項目`,
  InvoiceCancelled: ({ invoice: number }) => `取消帳單 ${number}`,
  InvoicePaid: ({ invoice: number }) => `帳單 ${number} 已付清`,
  LateFeeAdded: ({ invoice: number, fee }) => `為帳單 ${number} 加收逾期費用 ${format.money(fee)}`,
  InvoiceDeferred: ({ invoice: number, due }) => `將帳單 ${number} 的付款期限延至 ${format.day(due)}`,
  InvoiceResent: ({ invoice: number }) => `重新寄送帳單 ${number}`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === "" ? `取消帳單 ${number} 的付款平台` : `將帳單 ${number} 的付款平台設為 ${gateway}`,
  InvoiceReplaced: ({ invoice: number, by }) => `以 ${by} 替換帳單 ${number}`,
  InvoiceHeld: ({ invoice: number, hold }) => `擱置帳單 ${number}：${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `解除擱置帳單 ${number}`,
  InvoiceReopened: ({ invoice: number }) => `帳單 ${number} 恢復為未付`,
  CreditNoteIssued: ({ invoice: number, note, total }) =>
    `針對帳單 ${number} 開立貸項通知單 ${note}，金額 ${format.money(total)}`,
  DebitNoteIssued: ({ invoice: number, note, total }) =>
    `針對帳單 ${number} 開立借項通知單 ${note}，金額 ${format.money(total)}`,
  PaymentStruck: ({ invoice: number, amount, reference }) =>
    `撤銷帳單 ${number} 的付款紀錄 ${reference}，金額 ${format.money(amount)}`,
  NumberAdvanced: ({ document, number }) => `設定下一個編號：${vocabulary.documentKind[document]} ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `透過 ${gateway} 收到帳單 ${number} 的付款 ${format.money(amount)}（${reference}）`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `退還帳單 ${number} 的付款 ${reference}，金額 ${format.money(amount)}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `將帳單 ${number} 的付款 ${reference} 中的 ${format.money(amount)} 轉為餘額`,
  PaymentBegun: ({ invoice: number, gateway, amount }) =>
    `開始透過 ${gateway} 支付帳單 ${number}：${format.money(amount)}`,
  PaymentFailed: ({ invoice: number, gateway, reason }) => `透過 ${gateway} 支付帳單 ${number} 失敗：${reason}`,
  ChargeFailed: ({ invoice: number, gateway, method, amount, reason }) =>
    `透過 ${gateway}${method === "" ? "" : `（${method}）`} 自動扣款帳單 ${number}（${format.money(amount)}）失敗：${reason}`,
  RefundFailed: ({ gateway, payment, refund, reason }) =>
    `透過 ${gateway} 退還付款 ${payment}（${refund}）失敗：${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `透過 ${gateway} 收到 ${format.money(amount)}，不對應帳單（${reference}）`,
  MoneyPaidOut: ({ amount, gateway, reference }) =>
    `透過 ${gateway} 向客戶付款 ${format.money(amount)}（${reference}）`,
  MoneyReturned: ({ amount, reference }) => `退還付款 ${reference} 中不對應帳單的 ${format.money(amount)}`,
  MoneyStruck: ({ amount, reference }) => `從帳目中撤銷交易 ${reference} 的 ${format.money(amount)}`,
  TransactionEdited: ({ reference }) => `編輯交易 ${reference}`,
  BankStatementRead: ({ account, count }) => `匯入 ${account} 的銀行對帳單：${format.number(count)} 筆新入帳`,
  BankEntriesIgnored: ({ count }) => `忽略 ${format.number(count)} 筆銀行入帳`,
  BankEntriesReopened: ({ count }) => `重新開啟 ${format.number(count)} 筆銀行入帳`,
  InvoicesGathered: ({ amount, invoices }) => `將 ${invoices} 合併為一筆 ${format.money(amount)} 的付款`,
  PaymentLinkMade: ({ amount, invoices, recipient, until }) =>
    recipient === null
      ? `建立了 ${invoices} 的付款連結：${format.money(amount)}，有效期限至 ${format.day(until)}`
      : `已將 ${invoices} 的付款連結寄送至 ${recipient}：${format.money(amount)}，有效期限至 ${format.day(until)}`,
  PaymentLinkWithdrawn: ({ invoices, recipient }) =>
    recipient === null ? `撤銷了 ${invoices} 的付款連結` : `撤銷了寄送至 ${recipient} 的 ${invoices} 付款連結`,
  MethodLinkSent: ({ recipient, until }) =>
    `已將新增付款方式的連結寄送至 ${recipient}，有效期限至 ${format.day(until)}`,
  MethodLinkWithdrawn: ({ recipient }) => `撤銷了寄送至 ${recipient} 的付款方式連結`,
  PaymentReminded: ({ amount, invoices }) => `已提醒付款 ${invoices}：待付 ${format.money(amount)}`,
  PaymentMissing: ({ invoice: number }) => `帳單 ${number} 的付款未按時入帳`,
  CreditAdjusted: ({ amount, note }) => `調整餘額 ${format.money(amount)}：${note}`,
  StatementSent: ({ span }) => `寄送 ${format.span(span)} 的對帳單`,
  StatementSendingChosen: ({ every }) =>
    every === null ? "停止定期寄送對帳單" : every === "monthly" ? "對帳單改為每月寄送" : "對帳單改為每季寄送",
  CustomerDataExported: ({ parts }) =>
    `匯出帳戶資料：${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `儲存付款方式 ${label}`,
  PayMethodsArranged: ({ methods }) => `調整付款方式的扣款順序：${format.list(methods)}`,
  ChargingChosen: () => "修改帳單的自動扣款設定",
  PayMethodRemoved: ({ label }) => `刪除付款方式 ${label}`,
  PayMethodChanged: ({ label }) => `修改付款方式 ${label}`,
  PayMethodLapsed: ({ label }) => `刪除付款方式 ${label}：已無法扣款`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `客戶對付款 ${payment} 中的 ${format.money(amount)} 提出爭議（${reference}）`,
  DisputeChanged: ({ reference, state }) => `爭議 ${reference}：${vocabulary.disputeState[state]}`,
  DeliveryChanged: ({ correction, invoice: number, state }) =>
    correction === null
      ? `透過 Peppol 傳送的帳單 ${number}：${vocabulary.deliveryState[state]}`
      : `透過 Peppol 傳送的針對帳單 ${number} 的${vocabulary.documentKind[correction.kind]} ${correction.number}：${vocabulary.deliveryState[state]}`,
  DisputeAnswered: ({ reference, isSubmitted }) =>
    isSubmitted ? `提交爭議 ${reference} 的證據` : `撰寫爭議 ${reference} 的證據`,
  DisputeAccepted: ({ reference }) => `放棄爭議 ${reference}`,
  OrderPlaced: ({ order }) => `送出訂單 ${order}`,
  OrderAccepted: ({ order }) => `接受訂單 ${order}`,
  OrderCancelled: ({ cause, order }) =>
    cause === undefined ? `取消訂單 ${order}` : `取消訂單 ${order}：${vocabulary.refusalReason[cause]}`,
  OrderMarkedFraud: ({ order }) => `將訂單 ${order} 標記為詐騙`,
  OrderReopened: ({ order }) => `將訂單 ${order} 恢復為待處理`,
  OrderNoted: ({ order }) => `修改訂單 ${order} 的備註`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `移除訂單 ${order} 的標籤` : `為訂單 ${order} 加上標籤「${label}」`,
  OrderLabelsSaved: ({ labels }) =>
    Array.isReadonlyArrayEmpty(labels) ? "刪除所有訂單標籤" : `修改訂單標籤：${format.list(labels)}`,
  OrderReferred: ({ order, affiliate }) => `將訂單 ${order} 歸於推廣夥伴 ${affiliate}`,
  OrderNotReferred: ({ order }) => `移除訂單 ${order} 的推廣夥伴`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `撤銷訂單 ${order}，將帳單 ${number} 中的 ${format.money(amount)} 轉為餘額`,
  ServiceEdited: ({ service }) => `修改服務 ${service}`,
  ServicePasswordShown: ({ service }) => `查看服務 ${service} 的密碼`,
  ServiceFieldPasswordShown: ({ field, service }) => `查看服務 ${service} 的「${field}」中的密碼`,
  MailboxMade: ({ service, address }) => `為服務 ${service} 建立郵件信箱 ${address}`,
  MailboxChanged: ({ service, address }) => `變更服務 ${service} 的郵件信箱 ${address}`,
  MailboxRemoved: ({ service, address }) => `刪除服務 ${service} 的郵件信箱 ${address}`,
  SiteForwardsChanged: ({ service }) => `變更服務 ${service} 的郵件轉寄`,
  SiteBackupOrdered: ({ service }) => `開始備份服務 ${service}`,
  SiteBackupFailed: ({ service }) => `服務 ${service} 備份失敗`,
  SiteRestoreOrdered: ({ madeAt, service }) => `開始從 ${format.moment(madeAt)}的備份還原服務 ${service}`,
  SiteRestored: ({ madeAt, service }) => `已從 ${format.moment(madeAt)}的備份還原服務 ${service}`,
  SiteRestoreFailed: ({ madeAt, service }) => `從 ${format.moment(madeAt)}的備份還原服務 ${service} 失敗`,
  UnmatchedMailChanged: ({ service }) => `變更服務 ${service} 未符合地址郵件的處理方式`,
  AddressNamed: ({ address, name, service }) =>
    name === null
      ? `恢復服務 ${service} 的 ${address} 的預設反向解析`
      : `將服務 ${service} 的 ${address} 的反向解析設為 ${name}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `開通服務 ${service}`,
      suspend: `暫停服務 ${service}`,
      unsuspend: `恢復服務 ${service}`,
      terminate: `刪除服務 ${service}`,
      change: `在控制面板變更服務 ${service} 的方案`,
      password: `變更服務 ${service} 的密碼`,
      login: `登入服務 ${service} 的控制面板`,
      start: `啟動服務 ${service} 的機器`,
      shutdown: `關閉服務 ${service} 的機器`,
      reboot: `重新啟動服務 ${service} 的機器`,
      reinstall: `重新安裝服務 ${service} 的機器`,
    })[action],
  ForwardConsentAsked: ({ to }) => `向 ${to} 徵求郵件轉寄的同意`,
  ForwardConsentGiven: ({ by }) => `${by} 已同意郵件轉寄`,
  ForwardConsentDeclined: ({ by }) => `${by} 已拒絕郵件轉寄`,
  PassGiven: ({ service, to, until }) => `向 ${to} 傳送 ${service} 控制面板的連結，有效期限至 ${format.moment(until)}`,
  PassWithdrawn: ({ service, to }) => `取消 ${to} 對 ${service} 控制面板的臨時登入`,
  PassUsed: ({ by, service }) => `使用傳送給 ${by} 的連結登入 ${service} 的控制面板`,
  CancellationRequested: ({ endsOn, service }) => `將服務 ${service} 的終止日期設為 ${format.day(endsOn)}`,
  CancellationDismissed: ({ service }) => `撤銷服務 ${service} 的取消申請`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `取消服務 ${service} 的用量上限`
      : `將服務 ${service} 的用量費用上限設為每月 ${format.money(limit)}`,
  UsageReported: ({ service }) => `回報服務 ${service} 的用量`,
  DueDayMoved: ({ service, due }) => `為服務 ${service} 開立截至新到期日 ${format.day(due)} 的帳單`,
  UpgradeApplied: ({ service }) => `變更服務 ${service} 的方案`,
  ChangePlanned: ({ service, startsOn }) => `計劃自 ${format.day(startsOn)} 起變更服務 ${service} 的方案`,
  ChangeWithdrawn: ({ service }) => `撤回服務 ${service} 的變更`,
  ServiceTakenOver: ({ service }) => `從伺服器接管服務 ${service}`,
  ServiceLost: ({ service }) => `結束服務 ${service}：伺服器上沒有其帳戶`,
  ServiceCorrected: ({ service }) => `依伺服器資訊更正服務 ${service}`,
  ServiceEntered: ({ service }) => `手動登錄服務 ${service}`,
  ServiceHandedOver: ({ service, from, to }) => `將服務 ${service} 從 ${from} 轉移至 ${to}`,
  PricesChanged: ({ of, count, day }) =>
    `安排 ${format.number(count)} 個${of === "Services" ? "服務" : "網域"}自 ${format.day(day)} 起的新價格`,
  PriceChangeWithdrawn: ({ of, count, day }) =>
    `撤回 ${format.number(count)} 個${of === "Services" ? "服務" : "網域"}自 ${format.day(day)} 起的新價格`,
  DomainEdited: ({ domain }) => `修改網域 ${format.host(domain)}`,
  TransferPrepared: ({ domain }) => `填寫了網域 ${format.host(domain)} 的轉移碼`,
  DomainEntered: ({ domain }) => `手動登錄網域 ${format.host(domain)}`,
  DomainHandedOver: ({ domain, from, to }) => `將網域 ${format.host(domain)} 從 ${from} 轉移至 ${to}`,
  DomainOffered: ({ domain, to, until }) => `向 ${to} 移交網域 ${format.host(domain)}，接受期限 ${format.day(until)}`,
  DomainOfferWithdrawn: ({ domain, to }) => `取消向 ${to} 移交網域 ${format.host(domain)}`,
  DomainOfferDeclined: ({ domain, to }) => `拒絕接受網域 ${format.host(domain)} 的移交：${to}`,
  DomainActed: ({ domain, action }) =>
    ({
      register: `註冊網域 ${format.host(domain)}`,
      transfer: `開始轉入網域 ${format.host(domain)}`,
      renew: `續費網域 ${format.host(domain)}`,
      sync: `與註冊商同步網域 ${format.host(domain)}`,
      nameservers: `變更網域 ${format.host(domain)} 的名稱伺服器`,
      lock: `鎖定網域 ${format.host(domain)}，禁止轉移`,
      unlock: `解鎖網域 ${format.host(domain)}，允許轉移`,
      authCode: `取得網域 ${format.host(domain)} 的轉移碼`,
      contacts: `修改網域 ${format.host(domain)} 的聯絡資料`,
      verification: `要求網域 ${format.host(domain)} 的註冊人驗證電子郵件地址`,
      records: `變更網域 ${format.host(domain)} 的 DNS 記錄`,
      forwards: `變更網域 ${format.host(domain)} 的郵件轉寄`,
      idProtection: `設定網域 ${format.host(domain)} 的註冊資訊保護`,
      hosts: `更改網域 ${format.host(domain)} 之下的名稱伺服器`,
      sign: `開啟 ${format.host(domain)} 的 DNSSEC`,
      unsign: `關閉 ${format.host(domain)} 的 DNSSEC`,
      release: `將網域 ${format.host(domain)} 移交給其他註冊商`,
      removal: `申請刪除網域 ${format.host(domain)}`,
    })[action],
  ZoneChanged: ({ domain, ...change }) => {
    const { named, way } = outlineOf(change);
    const what = listed(format, named);
    return {
      added: `新增網域 ${format.host(domain)} 的 DNS 記錄：${what}`,
      removed: `刪除網域 ${format.host(domain)} 的 DNS 記錄：${what}`,
      changed: `變更網域 ${format.host(domain)} 的 DNS 記錄：${what}`,
    }[way];
  },
  AutoRenewChanged: ({ domain, on }) => `${on ? "開啟" : "關閉"}網域 ${format.host(domain)} 的自動續費`,
  DomainExtraOrdered: ({ domain, extra }) => `為網域 ${format.host(domain)} 訂購「${vocabulary.domainExtra[extra]}」`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `網域 ${format.host(domain)} 的「${vocabulary.domainExtra[extra]}」將於 ${format.day(endsOn)} 結束`,
  DomainsDiffer: ({ domains }) => `發現與註冊商的差異：${format.number(domains)} 個網域`,
  AffiliateJoined: () => "加入推廣計畫",
  AffiliateCodeChanged: ({ from, to }) => `將推廣代碼從 ${from} 改為 ${to}`,
  PayoutRequested: ({ account, amount, kind }) =>
    `申請提取 ${format.money(amount)} 至銀行帳戶 ${account.ending}（${vocabulary.payoutSource[kind]}）`,
  PayoutWithdrawn: ({ amount }) => `撤回提取 ${format.money(amount)} 的申請`,
  PayoutDeclined: ({ amount, reason }) => `拒絕提取 ${format.money(amount)}：${reason}`,
  CommissionPaid: ({ amount }) => `將佣金 ${format.money(amount)} 轉為餘額`,
  CommissionApproved: ({ amount }) => `核准佣金 ${format.money(amount)}`,
  CommissionReversed: ({ amount }) => `撤銷佣金 ${format.money(amount)}`,
  CommissionSettled: ({ amount, reference }) => `登記佣金 ${format.money(amount)} 的支付（${reference}）`,
  BillableAdded: ({ billable }) => `新增待計費項目「${billable}」`,
  BillableEdited: ({ billable, cost }) =>
    cost === null
      ? `修改待計費項目「${billable}」`
      : `修改待計費項目「${billable}」：${format.money(cost.before)} → ${format.money(cost.after)}`,
  BillableStopped: ({ billable }) => `停止待計費項目「${billable}」`,
  BillableDeleted: ({ billable }) => `刪除待計費項目「${billable}」`,
  QuoteDelivered: ({ quote }) => `寄送報價單 ${quote}`,
  QuoteMade: ({ quote, recipient, until }) =>
    recipient === null
      ? `為帳戶擁有者產生了報價單 ${quote}，有效期限至 ${format.day(until)}`
      : `已將報價單 ${quote} 寄送至 ${recipient}，有效期限至 ${format.day(until)}`,
  QuoteMessaged: ({ quote }) => `就報價單 ${quote} 留言`,
  QuoteChangeRequested: ({ quote }) => `申請修改報價單 ${quote}`,
  QuoteRenewalRequested: ({ quote }) => `重新申請報價單 ${quote}`,
  QuoteAccepted: ({ quote, invoice: number }) => `接受報價單 ${quote}，產生帳單 ${number}`,
  QuoteDeclined: ({ quote }) => `拒絕報價單 ${quote}`,
  CampaignMoved: ({ name, status }) => `郵件活動「${name}」：${vocabulary.campaignStatus[status]}`,
  QuoteHeld: ({ quote }) => `擱置報價單 ${quote}`,
  QuoteWithdrawn: ({ quote }) => `撤回報價單 ${quote}`,
  ProjectCreated: ({ project }) => `建立專案「${project}」`,
  ProjectEdited: ({ changes, project }) =>
    `修改專案「${project}」：${Array.join(Array.map(changes, projectChanged), "；")}`,
  ProjectDeleted: ({ project }) => `刪除專案「${project}」`,
  TaskAdded: ({ project, projectTask: task }) => `為專案「${project}」新增任務「${task}」`,
  TaskEdited: ({ project, projectTask: task }) => `修改專案「${project}」的任務「${task}」`,
  TaskDone: ({ project, projectTask: task }) => `將專案「${project}」的任務「${task}」標示為已完成`,
  TaskReopened: ({ project, projectTask: task }) => `將專案「${project}」的任務「${task}」標示為未完成`,
  TaskRemoved: ({ project, projectTask: task }) => `刪除專案「${project}」的任務「${task}」`,
  TasksArranged: ({ project }) => `重新排列專案「${project}」的任務`,
  TaskListTaken: ({ list, project }) => `將任務清單「${list}」中的任務新增到專案「${project}」`,
  TimerStarted: ({ project }) => `在專案「${project}」中啟動計時器`,
  TimerStopped: ({ minutes, project }) => `在專案「${project}」中停止計時器，歷時 ${format.minutes(minutes)}`,
  TimeEntered: ({ minutes, project }) => `為專案「${project}」輸入 ${format.minutes(minutes)} 工時`,
  TimeEdited: ({ project }) => `修改專案「${project}」的工時`,
  TimeRemoved: ({ project }) => `刪除專案「${project}」的工時`,
  TimeBilled: ({ amount, minutes, project }) =>
    `將專案「${project}」的 ${format.minutes(minutes)} 工時計費，金額 ${format.money(amount)}`,
  ProjectFileAdded: ({ file, project }) => `為專案「${project}」新增 ${file}`,
  ProjectFileRemoved: ({ file, project }) => `從專案「${project}」中刪除 ${file}`,
  ProjectNoted: ({ project }) => `在專案「${project}」中給員工留言`,
  ProjectMessaged: ({ project }) => `在專案「${project}」中給客戶留言`,
  ProjectAnswered: ({ project }) => `在專案「${project}」中留言`,
  TaskConfirmed: ({ project, projectTask: task }) => `確認專案「${project}」的任務「${task}」`,
  TaskReturned: ({ project, projectTask: task }) => `退回專案「${project}」的任務「${task}」`,
  ProjectTicketLinked: ({ project, ticket }) => `將工單 ${ticket} 關聯到專案「${project}」`,
  ProjectTicketUnlinked: ({ project, ticket }) => `解除工單 ${ticket} 與專案「${project}」的關聯`,
  ProjectInvoiceLinked: ({ invoice: number, project }) => `將帳單 ${number} 關聯到專案「${project}」`,
  ProjectInvoiceUnlinked: ({ invoice: number, project }) => `解除帳單 ${number} 與專案「${project}」的關聯`,
  MessageSent: ({ subject, customers }) => `向 ${format.number(customers)} 位客戶傳送訊息「${subject}」`,
  TicketOpened: ({ ticket }) => `建立工單 ${ticket}`,
  TicketReplied: ({ ticket }) => `回覆工單 ${ticket}`,
  TicketNoted: ({ ticket }) => `為工單 ${ticket} 新增內部備註`,
  TicketMailAdmitted: ({ sender, ticket }) => `接受工單 ${ticket} 中來自 ${sender} 的郵件`,
  TicketMailDismissed: ({ sender, ticket }) => `拒絕工單 ${ticket} 中來自 ${sender} 的郵件`,
  TicketEdited: ({ ticket, changes }) => `修改工單 ${ticket}：${Array.join(Array.map(changes, changed), "；")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `修改工單 ${ticket} 的${format.list(Array.map(fields, (name) => `「${name}」`))}`,
  TicketFieldPasswordShown: ({ field, ticket }) => `查看工單 ${ticket} 的「${field}」中的密碼`,
  TicketDeleted: ({ ticket }) => `刪除工單 ${ticket}`,
  TicketsMerged: ({ ticket, merged }) => `將工單 ${format.list(merged)} 合併到工單 ${ticket}`,
  TicketSplit: ({ ticket, into }) => `將工單 ${ticket} 的部分訊息拆分為新工單 ${into}`,
  TicketRedacted: ({ ticket }) => `抹去工單 ${ticket} 中的內容`,
  TicketMessageDeleted: ({ ticket }) => `刪除工單 ${ticket} 中的一則訊息`,
  TicketRuled: ({ rule, ticket }) => `對工單 ${ticket} 套用規則「${rule}」`,
  TicketPlanned: ({ ticket }) => `為工單 ${ticket} 安排預定操作`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `執行工單 ${ticket} 的預定操作`,
      dropped: `取消工單 ${ticket} 的預定操作`,
      failed: `工單 ${ticket} 的預定操作失敗`,
    })[state],
  TicketJudged: ({ ticket }) => `評價工單 ${ticket} 的支援`,
  TicketLinkSent: ({ ticket }) => `傳送工單 ${ticket} 的新連結`,
  TicketsClaimed: ({ tickets }) => `接管開戶前的工單：${format.list(tickets)}`,
  TicketClosed: ({ ticket }) => `關閉工單 ${ticket}`,
  TicketReopened: ({ ticket }) => `重新開啟工單 ${ticket}`,
  AccountCreated: () => "建立帳戶",
  AccountClosed: () => "關閉帳戶",
  ClosurePlanned: ({ closesOn, erasesOn }) =>
    erasesOn === null
      ? `定於 ${format.day(closesOn)} 關閉帳戶`
      : `定於 ${format.day(closesOn)} 關閉帳戶，${format.day(erasesOn)} 清除資料`,
  ClosureWithdrawn: () => "取消關閉帳戶的安排",
  ErasurePlanned: ({ day }) => (day === null ? "取消清除客戶資料的日期" : `定於 ${format.day(day)} 清除客戶資料`),
  CustomerErased: () => "清除客戶資料；保留帳務紀錄",
  CustomersMerged: ({ from }) => `將帳戶 ${from} 合併到此帳戶`,
  CustomersSplit: ({ from }) => `已與帳戶 ${from} 重新拆分`,
  DuplicateIgnored: () => "標記為與另一帳戶不是同一客戶",
  DuplicateRestored: () => "重新列為另一帳戶的疑似重複",
  AccountMarked: ({ status }) => ({ active: "將客戶標記為正常", inactive: "將客戶標記為未使用" })[status],
  AccountEntered: () => "切換到此帳戶",
  AccountJoined: () => "接受加入帳戶的邀請",
  AccountLeft: () => "退出帳戶",
  InvitationDeclined: ({ name }) => `拒絕加入帳戶的邀請：${name}`,
  InvitationWanted: ({ name }) => `申請新的邀請：${name}`,
  PermissionsRequested: ({ name, permissions }) => `${name} 申請權限：${allowed(format, permissions)}`,
  PermissionsGranted: ({ name, permissions, until }) =>
    until === null
      ? `授予 ${name} 權限：${allowed(format, permissions)}`
      : `授予 ${name} 權限（至 ${format.instant(until)}）：${allowed(format, permissions)}`,
  PermissionsDeclined: ({ name }) => `拒絕 ${name} 的權限申請`,
  PermissionsEnded: ({ name }) => `結束 ${name} 的臨時權限`,
  AccountOffered: ({ name, until }) => `向 ${name} 提出帳戶轉讓，接受期限 ${format.day(until)}`,
  OfferWithdrawn: ({ name }) => `取消向 ${name} 轉讓帳戶`,
  OfferDeclined: ({ name }) => `拒絕接受帳戶轉讓：${name}`,
  OwnerChanged: ({ owner }) => `將帳戶轉讓給 ${owner}`,
  ProfileChanged: ({ parts }) =>
    parts === undefined
      ? "修改帳戶資料"
      : `修改帳戶資料：${format.list(Array.map(parts, (part) => vocabulary.profileField[part]))}`,
  TermChanged: ({ on, term }) => (on ? `約定：${vocabulary.term[term]}` : `取消約定：${vocabulary.term[term]}`),
  GroupChanged: ({ group }) => (group === null ? "將客戶移出群組" : `將客戶加入群組「${group}」`),
  FieldPasswordShown: ({ field }) => `查看「${field}」中的密碼`,
  PayerChanged: ({ payer }) => (payer === null ? "帳單抬頭改回客戶" : `帳單抬頭改為 ${payer}`),
  MailsChosen: () => "修改要接收的郵件",
  CreditUseChosen: ({ isAutomatic }) => (isAutomatic ? "新帳單自動使用餘額" : "新帳單不再自動使用餘額"),
  ReceivingChosen: () => "修改帳單的接收方式",
  ConsentGiven: ({ choice, words }) => {
    const said = choice === "all" ? "同意接收最新消息與優惠" : "同意每季接收一封最新消息與優惠";
    return words === null ? said : `${said}：「${words}」`;
  },
  ConsentWithdrawn: () => "撤回接收最新消息與優惠的同意",
  EmailChanged: ({ email }) => `將電子郵件地址改為 ${email}`,
  EmailChangeRequested: ({ email }) => `申請將電子郵件地址改為 ${email}`,
  EmailRestored: ({ email }) => `撤回變更，電子郵件地址恢復為 ${email}`,
  EmailVerified: () => "驗證電子郵件地址",
  TaxIdConfirmed: ({ taxId }) => `稅務機關確認稅號 ${taxId} 有效`,
  TaxIdUnknown: ({ taxId }) => `稅務機關查無稅號 ${taxId}`,
  PasswordChanged: () => "變更密碼",
  PasswordRemoved: () => "移除密碼",
  MailCodesAllowed: () => "開啟郵件驗證碼登入",
  MailCodesForbidden: () => "關閉郵件驗證碼登入",
  SignInNoticesChosen: ({ notices }) => `選擇登入相關郵件：${noticed(format, notices)}`,
  PersonConfirmed: () => "再次驗證身分",
  PasswordResetRequested: () => "申請重設密碼",
  TotpEnabled: () => "設定驗證器",
  TotpDisabled: () => "移除驗證器",
  PasskeyAdded: ({ name }) => `新增通行金鑰 ${name}`,
  PasskeyRemoved: ({ name }) => `刪除通行金鑰 ${name}`,
  RecoveryCodesRenewed: () => "產生新的復原碼",
  RecoveryCodeUsed: () => "使用復原碼",
  SecondStepsRemoved: () => "取消兩步驟驗證",
  LetIn: ({ device: from }) => `由其他裝置放行：${device(from)}`,
  LetInRefused: ({ device: from }) => `拒絕放行：${device(from)}`,
  SecondStepsEnding: ({ reason }) => `已安排取消兩步驟驗證：${reason}`,
  SecondStepsKept: () => "保留兩步驟驗證",
  SignedIn: ({ device: from, ways }) => `登入：${device(from)}${signedInWith(format, ways)}`,
  SignInFailed: ({ device: from, guessed }) => `登入失敗：${device(from)}（${vocabulary.guessed[guessed]}）`,
  SessionsEnded: ({ name, sessions }) => `已讓 ${name} 在 ${format.number(sessions)} 處登出`,
  EntryLinkMade: ({ name }) => `為 ${name} 建立登入連結`,
  PhonePinMade: () => "產生電話 PIN 碼",
  IdentityConnected: ({ name }) => `連結 ${name} 帳戶`,
  IdentityDisconnected: ({ name }) => `解除 ${name} 帳戶的連結`,
  ApplicationAllowed: ({ name }) => `授權應用程式 ${name}`,
  ApplicationWithdrawn: ({ name }) => `撤銷對 ${name} 的授權`,
  ApplicationSecretRenewed: ({ name }) => `重新產生 ${name} 的密鑰`,
  ApiKeyReplaced: ({ name, until }) => `更換 API 金鑰 ${name}，舊金鑰有效期限至 ${format.day(until)}`,
  SecretReplaced: ({ name, secret }) => `更換 ${name} 的「${secret}」`,
  SigningKeyReplaced: () => "更換應用程式簽章密鑰",
  CalendarShared: () => "建立行事曆的 iCal 網址",
  CalendarUnshared: () => "撤銷行事曆的 iCal 網址",
  ColleagueLeft: ({ name }) => `停用管理員 ${name}`,
  SiteClosingPlanned: ({ endsAt, startsAt }) =>
    endsAt === null
      ? `計劃自 ${format.instant(startsAt)} 起關閉頁面`
      : `計劃關閉頁面：${format.instants({ from: startsAt, until: endsAt })}`,
  SiteClosingDropped: ({ startsAt }) => `取消原定 ${format.instant(startsAt)} 的頁面關閉`,
  SiteOpened: () => "向客戶開放頁面",
  ColleagueLeaving: ({ at, name }) => `計劃於 ${format.instant(at)}停用管理員 ${name}`,
  ColleagueStays: ({ name }) => `取消停用管理員 ${name}的計劃`,
  ColleagueReturned: ({ name }) => `啟用管理員 ${name}`,
  AccessRequested: () => "申請更多權限",
  AccessDeclined: ({ name }) => `拒絕管理員 ${name}的權限申請`,
  LookedAsRole: ({ name }) => `以角色 ${name}檢視後台`,
  PhonePinCompared: ({ isRight }) => (isRight ? "電話 PIN 碼正確" : "電話 PIN 碼錯誤"),
  PhoneCodeSent: () => "已寄出通話驗證碼",
  PhoneCodeHeard: () => "通話驗證碼正確",
  EntryLinksAllowed: ({ on }) => (on ? "允許登入連結" : "不再允許登入連結"),
  SignInServiceSwitched: ({ on, service }) => (on ? `啟用 ${service} 登入` : `停用 ${service} 登入`),
  MailsSwitched: ({ on }) => (on ? "恢復郵件寄送" : "停止郵件寄送"),
  MailReturned: ({ reason, recipient }) => `寄往 ${recipient} 的郵件被退回：${reason}`,
  VisitorBlocked: ({ network }) => `暫時禁止從 ${network} 登入員工後台：失敗次數過多`,
  ErrandBegun: ({ as, mayChange, minutes, reason }) => {
    const errand = `以 ${as} 的身分開啟帳戶（${format.minutes(minutes)}，${mayChange ? "可編輯" : "唯讀"}）`;
    return reason === "" ? errand : `${errand}：${reason}`;
  },
  TodoAdded: ({ todo }) => `新增待辦事項「${todo}」`,
  TodoEdited: ({ todo }) => `修改待辦事項「${todo}」`,
  TodoHanded: ({ from, to, todo }) => {
    if (to === null)
      return from === null ? `取消待辦事項「${todo}」的負責人` : `取消由 ${from} 負責的待辦事項「${todo}」`;
    return from === null ? `將待辦事項「${todo}」指派給 ${to}` : `將待辦事項「${todo}」從 ${from} 轉交給 ${to}`;
  },
  TodoDone: ({ todo }) => `將待辦事項「${todo}」標示為已完成`,
  TodoReopened: ({ todo }) => `將待辦事項「${todo}」標示為未完成`,
  TodoStepDone: ({ step, todo }) => `將待辦事項「${todo}」的步驟「${step}」標示為已完成`,
  TodoStepReopened: ({ step, todo }) => `將待辦事項「${todo}」的步驟「${step}」標示為未完成`,
  TodoRemoved: ({ todo }) => `刪除待辦事項「${todo}」`,
  RecordSaved: ({ record, name }) => `儲存${records[record]} ${name}`,
  IssueTold: ({ name, status }) => `網路事件「${name}」：${vocabulary.issueStatus[status]}`,
  FollowingChanged: () => "變更網路通知設定",
  NameWatched: ({ domain }) => `開啟網域 ${format.host(domain)} 的可註冊通知`,
  NameUnwatched: ({ domain }) => `關閉網域 ${format.host(domain)} 的可註冊通知`,
  WatchedNameFree: ({ domain }) => `關注的網域 ${format.host(domain)} 可註冊`,
  StockAwaited: ({ name, quantity }) => `登記到貨通知：${format.number(quantity)} × ${name}`,
  StockForgone: ({ name }) => `取消到貨登記：${name}`,
  StockKept: ({ name, quantity, until }) =>
    `為登記者保留至 ${format.instant(until)}：${format.number(quantity)} × ${name}`,
  StockReleased: ({ name, quantity }) => `為登記者的保留已到期：${format.number(quantity)} × ${name}`,
  IssueFollowed: ({ name }) => `訂閱網路事件「${name}」`,
  IssueUnfollowed: ({ name }) => `取消訂閱網路事件「${name}」`,
  FollowerAdded: () => "訪客已訂閱網路狀態",
  FollowerRemoved: () => "訪客已取消訂閱網路狀態",
  ServerSilent: ({ checks, name }) => `伺服器 ${name} 無回應：${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `伺服器 ${name} 恢復回應：${asked(format, checks)}`,
  ServerEntered: ({ name }) => `登入伺服器 ${name} 的控制面板`,
  CertificateTrusted: ({ fingerprint, name }) => `信任伺服器 ${name} 的憑證 ${fingerprint}`,
  RecordDeleted: ({ record, name }) => `刪除${records[record]} ${name}`,
  TextReworded: ({ language, text }) => `修改頁面文字（${endonyms[language]}）：${text}`,
  ArticleSaved: ({ name }) => `儲存說明文章「${name}」`,
  ArticleWritten: ({ language, name }) => `撰寫說明文章「${name}」（${endonyms[language]}）`,
  ArticlePublished: ({ languages, name }) =>
    `發布說明文章「${name}」（${format.list(Array.map(languages, (language) => endonyms[language]))}）`,
  TranslationRemoved: ({ language, name }) => `刪除說明文章「${name}」的譯文（${endonyms[language]}）`,
  RecordsArranged: ({ record }) => `調整順序：${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) => `批次建立了 ${format.number(count)} 個以 ${prefix} 開頭的優惠碼`,
  ProductTried: ({ name, server }) => `在 ${server} 上試開通 ${name}`,
  CostsChanged: ({ registrar, extensions }) => `${registrar} 調整了 ${format.number(extensions)} 個後綴的成本`,
  PricesAdopted: ({ extensions }) => `按成本計算 ${format.number(extensions)} 個後綴的價格`,
  ExtensionsChanged: ({ extensions }) => `批次修改 ${format.number(extensions)} 個網域後綴`,
  UnionRulesAdded: ({ rules }) => `為歐盟新增 ${format.number(rules)} 條稅務規則`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `採用歐洲中央銀行 ${format.day(day)} 的匯率；價格隨之調整`
      : `採用歐洲中央銀行 ${format.day(day)} 的匯率`,
  TaxRateChanged: ({ before, country, rate }) =>
    `${format.country(country)}的稅率由 ${format.rate(before)} 變為 ${format.rate(rate)}`,
  JobFailed: ({ task, subject }) => `工作失敗：${vocabulary.task[task]}${subject === "" ? "" : `（${subject}）`}`,
  JobRetried: ({ task, subject }) => `重試失敗的工作：${vocabulary.task[task]}（${subject}）`,
  WorkAssigned: ({ from, kind, subject, to }) => {
    const work = `${vocabulary.queueKind[kind]}（${subject}）`;
    if (to === null) return from === null ? `取消了工作的負責人：${work}` : `取消由 ${from} 負責的工作：${work}`;
    return from === null ? `將工作指派給 ${to}：${work}` : `將工作從 ${from} 轉交給 ${to}：${work}`;
  },
  WorkScheduled: ({ dueOn, kind, subject }) =>
    dueOn === null
      ? `取消了工作的截止日期：${vocabulary.queueKind[kind]}（${subject}）`
      : `將工作的截止日期設為 ${format.day(dueOn)}：${vocabulary.queueKind[kind]}（${subject}）`,
  JobDismissed: ({ task, subject }) => `放棄失敗的工作：${vocabulary.task[task]}（${subject}）`,
  TaskPostponed: ({ name, note, task, until }) => {
    const what = `${vocabulary.scheduledTask[task]}，${name}${note === "" ? "" : `：${note}`}`;
    return until === null ? `略過一次：${what}` : `延後到 ${format.day(until)}：${what}`;
  },
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null ? "手動啟動每日工作" : `手動啟動部分每日工作：${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `透過通知 ${hook} 傳送測試`,
  ReportsSent: ({ reports }) => `已寄送報表：${reports}`,
  BooksHandedOver: ({ entries, month }) => `已交出${format.month(month)}的帳簿：${format.number(entries)} 筆分錄`,
  BooksTakenBack: ({ month }) => `已撤銷交出${format.month(month)}的帳簿`,
  DailyWorkDone: ({ failures, tasks }) => {
    if (tasks === null) return failures === 0 ? "完成每日工作" : `完成每日工作，其中 ${format.number(failures)} 項失敗`;
    return failures === 0
      ? `完成部分每日工作：${dailyTasks(format, tasks)}`
      : `完成部分每日工作，其中 ${format.number(failures)} 項失敗：${dailyTasks(format, tasks)}`;
  },
  HostedLooksOrdered: ({ services }) => `重新檢查 ${format.number(services)} 個代管服務的網域`,
  FileHomeChanged: ({ fileKind, store }) =>
    `變更檔案的存放位置：${vocabulary.fileKind[fileKind]} → ${store ?? "本伺服器"}`,
  FilesMoved: ({ fileKind, files }) => `移動 ${format.number(files)} 個檔案：${vocabulary.fileKind[fileKind]}`,
  BackupsPlanned: ({ keepDays, where }) =>
    where === null ? "關閉每日備份" : `每日備份保存到 ${where}，保留 ${format.number(keepDays)} 天`,
  BackupKeyMade: () => "建立備份伺服器的新金鑰",
  BackupMade: ({ name, size }) => `建立備份 ${name}（${format.fileSize(size)}）`,
  BackupTaken: ({ name }) => `下載備份 ${name}`,
  ImportDone: ({ added, source }) => `從 ${source} 匯入了 ${format.number(added)} 筆記錄`,
  VersionChanged: ({ backup, from, to }) =>
    from === null
      ? `更新 wsctl ${to} 的擴充功能；更新前的備份：${backup}`
      : `將 wsctl 從 ${from} 更新到 ${to}；更新前的備份：${backup}`,
  NoteAdded: ({ sticky }) => (sticky ? "新增置頂備註" : "新增備註"),
  NoteEdited: ({ sticky }) => (sticky ? "修改置頂備註" : "修改備註"),
  NoteRemoved: () => "刪除備註",
  AccountFileAdded: ({ shared, title }) => (shared ? `與客戶共用檔案「${title}」` : `新增檔案「${title}」`),
  AccountFileChanged: ({ shared, title }) =>
    shared ? `修改客戶可見的檔案「${title}」` : `修改僅員工可見的檔案「${title}」`,
  AccountFileRemoved: ({ title }) => `刪除檔案「${title}」`,
  TicketFeeProposed: ({ amount, description, ticket }) =>
    `在工單 ${ticket} 中提出「${description}」，${format.money(amount)}`,
  TicketFeeAccepted: ({ amount, description, ticket }) =>
    `接受工單 ${ticket} 中的「${description}」，${format.money(amount)}`,
  TicketFeeDeclined: ({ amount, description, ticket }) =>
    `拒絕工單 ${ticket} 中的「${description}」，${format.money(amount)}`,
  TicketFeeWithdrawn: ({ amount, description, ticket }) =>
    `撤回工單 ${ticket} 中的「${description}」，${format.money(amount)}`,
  ProjectAgreed: ({ amount, project }) => `為專案「${project}」約定 ${format.money(amount)}`,
  ProjectPriceBilled: ({ amount, project }) => `將專案「${project}」計費，金額 ${format.money(amount)}`,
  TicketBilled: ({ amount, description, ticket }) =>
    `在工單 ${ticket} 中為「${description}」計費 ${format.money(amount)}`,
});

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "第一個名稱伺服器的前置詞",
  secondPrefix: "第二個名稱伺服器的前置詞",
  prefixHint: "ns1 → ns1.example.com",
};

export const installation: Messages["installation"] = {
  full: "完整存取權限",
  support: "技術支援",
  billing: "帳單與付款",
  onHold: "擱置",
  inProgress: "處理中",
  notSetUp: "wsctl 尚未設定；設定連結見伺服器的輸出",
};

export const event: Messages["event"] = {
  customer: "客戶",
  subject: "主旨",
  department: "部門",
  assignee: "負責人",
  product: "產品",
  domain: "網域",
  total: "總額",
  status: "狀態",
  open: "在 wsctl 中開啟",
};

export const objection: Messages["objection"] = {
  fact: (name, value) => `${name}：${value}`,
  subject: (number) => `帳單 ${number} 更正`,
  kind: "類型",
  expected: "應付金額",
};

export const handWork: Messages["handWork"] = {
  subject: (action, service) =>
    ({
      create: `待開通：${service}`,
      suspend: `待暫停：${service}`,
      unsuspend: `待恢復：${service}`,
      terminate: `待刪除：${service}`,
      change: `待變更：${service}`,
    })[action],
  note: "無控制面板；伺服器上未做任何變更",
};
