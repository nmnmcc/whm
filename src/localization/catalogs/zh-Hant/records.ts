import { Array } from "effect";

import type { RecordKind, TicketChange } from "#domain/Activity";
import { endonyms } from "#domain/Language";

import type { Messages } from "../../Messages.ts";
import { vocabulary } from "./vocabulary.ts";

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `${company} – 帳單 ${number}`,
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what}（${period}）`,
  option: (name, choice) => `${name}：${choice}`,
  setupFee: (name) => `${name} – 開通費`,
  promotion: (code, name) => `優惠碼 ${code} – ${name}`,
  registration: (domain, n) => `註冊網域 ${domain}，${n.text} 年`,
  transfer: (domain, n) => `轉入網域 ${domain}，延長 ${n.text} 年`,
  renewal: (domain, n) => `續費網域 ${domain}，${n.text} 年`,
  change: (from, to) => `由 ${from} 變更為 ${to}`,
  changedOptions: (name) => `變更 ${name} 的選項`,
  quote: (number, subject) => `報價單 ${number}：${subject}`,
  times: (count, what) => `${what} × ${count}`,
  lateFee: "逾期付款費用",
  funds: "帳戶餘額儲值",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "逾期未付款",
  Staff: ({ note }) => note,
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `用於支付帳單 ${number}`,
  Overpaid: ({ invoice: number }) => `帳單 ${number} 的溢付款項`,
  FundsAdded: ({ invoice: number }) => `透過帳單 ${number} 儲值`,
  InvoiceCancelled: ({ invoice: number }) => `帳單 ${number} 取消後退回`,
  InvoiceReduced: ({ invoice: number }) => `帳單 ${number} 減額後退回`,
  PaymentCredited: ({ payment }) => `付款 ${payment} 退至餘額`,
  RefundTaken: ({ refund }) => `隨退款 ${refund} 扣回`,
  WrittenOff: ({ refund }) => `沖銷：退款 ${refund} 中含有已使用的餘額`,
  Downgraded: ({ service }) => `${service} 未使用的時間`,
  Commission: () => "推廣佣金",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  addon: "附加項目",
  admin: "管理員",
  affiliate: "推廣帳戶",
  announcement: "公告",
  apiKey: "API 金鑰",
  article: "文章",
  authority: "稅務機關",
  cannedReply: "預設回覆",
  category: "分類",
  contact: "聯絡人",
  currency: "貨幣",
  customer: "客戶",
  customerGroup: "客戶群組",
  department: "部門",
  download: "下載檔案",
  gateway: "付款方式",
  mailAccount: "郵件帳戶",
  mailFilter: "郵件篩選條件",
  networkIssue: "網路事件",
  optionGroup: "選項群組",
  picture: "圖片",
  product: "產品",
  productGroup: "產品群組",
  promotion: "優惠",
  quote: "報價單",
  registrar: "註冊商",
  role: "角色",
  server: "伺服器",
  settings: "設定",
  taxRule: "稅務規則",
  template: "郵件範本",
  ticketRule: "工單規則",
  ticketStatus: "工單狀態",
  tld: "網域後綴",
};

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `建立帳單草稿，金額 ${format.money(total)}`,
  DraftEdited: () => "修改帳單草稿",
  DraftCancelled: () => "取消帳單草稿",
  InvoiceCreated: ({ invoice: number, total }) => `建立帳單 ${number}，金額 ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `開立帳單 ${number}`,
  InvoiceEdited: ({ invoice: number }) => `修改帳單 ${number}`,
  InvoiceReduced: ({ invoice: number }) => `移除帳單 ${number} 中的部分項目`,
  InvoiceCancelled: ({ invoice: number }) => `取消帳單 ${number}`,
  InvoiceWaived: ({ invoice: number }) => `取消帳單 ${number}，並免除相應期間的費用`,
  InvoicePaid: ({ invoice: number }) => `帳單 ${number} 已付清`,
  LateFeeAdded: ({ invoice: number, fee }) => `為帳單 ${number} 加收逾期費用 ${format.money(fee)}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `透過 ${gateway} 收到帳單 ${number} 的付款 ${format.money(amount)}（${reference}）`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `退還帳單 ${number} 的付款 ${reference}，金額 ${format.money(amount)}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `將帳單 ${number} 的付款 ${reference} 中的 ${format.money(amount)} 轉為餘額`,
  ChargeFailed: ({ invoice: number, gateway, reason }) => `透過 ${gateway} 自動扣款帳單 ${number} 失敗：${reason}`,
  CreditAdjusted: ({ amount, note }) => `調整餘額 ${format.money(amount)}：${note}`,
  PayMethodKept: ({ label }) => `儲存付款方式 ${label}`,
  PayMethodPreferred: ({ label }) => `將付款方式 ${label} 設為自動扣款方式`,
  PayMethodRemoved: ({ label }) => `移除付款方式 ${label}`,
  OrderPlaced: ({ order }) => `送出訂單 ${order}`,
  OrderAccepted: ({ order }) => `接受訂單 ${order}`,
  OrderCancelled: ({ order }) => `取消訂單 ${order}`,
  OrderMarkedFraud: ({ order }) => `將訂單 ${order} 標記為詐騙`,
  ServiceEdited: ({ service }) => `修改服務 ${service}`,
  ServicePasswordShown: ({ service }) => `查看服務 ${service} 的密碼`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `開通服務 ${service}`,
      suspend: `暫停服務 ${service}`,
      unsuspend: `恢復服務 ${service}`,
      terminate: `刪除服務 ${service}`,
      change: `在控制面板變更服務 ${service} 的方案`,
      password: `變更服務 ${service} 的密碼`,
      login: `登入服務 ${service} 的控制面板`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `申請立即取消服務 ${service}`,
      end_of_period: `申請在到期時取消服務 ${service}`,
    })[kind],
  CancellationDismissed: ({ service }) => `撤銷服務 ${service} 的取消申請`,
  UpgradeApplied: ({ service }) => `變更服務 ${service} 的方案`,
  AddonOrdered: ({ service, addon }) => `為服務 ${service} 訂購附加項目 ${addon}`,
  DomainEdited: ({ domain }) => `修改網域 ${format.host(domain)}`,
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
    })[action],
  AutoRenewChanged: ({ domain, on }) => `${on ? "開啟" : "關閉"}網域 ${format.host(domain)} 的自動續費`,
  AffiliateJoined: () => "加入推廣計畫",
  CommissionPaid: ({ amount }) => `將佣金 ${format.money(amount)} 轉為餘額`,
  CommissionApproved: ({ amount }) => `核准佣金 ${format.money(amount)}`,
  CommissionReversed: ({ amount }) => `撤銷佣金 ${format.money(amount)}`,
  CommissionSettled: ({ amount, reference }) => `登記佣金 ${format.money(amount)} 的支付（${reference}）`,
  QuoteDelivered: ({ quote }) => `寄送報價單 ${quote}`,
  QuoteAccepted: ({ quote, invoice: number }) => `接受報價單 ${quote}，產生帳單 ${number}`,
  QuoteDeclined: ({ quote }) => `拒絕報價單 ${quote}`,
  MessageSent: ({ subject, customers }) => `向 ${format.number(customers)} 位客戶傳送訊息「${subject}」`,
  TicketOpened: ({ ticket }) => `建立工單 ${ticket}`,
  TicketReplied: ({ ticket }) => `回覆工單 ${ticket}`,
  TicketNoted: ({ ticket }) => `為工單 ${ticket} 新增內部備註`,
  TicketMailAdmitted: ({ sender, ticket }) => `將 ${sender} 的郵件加入工單 ${ticket}`,
  TicketMailDismissed: ({ sender, ticket }) => `捨棄工單 ${ticket} 中來自 ${sender} 的郵件`,
  TicketEdited: ({ ticket, changes }) => `修改工單 ${ticket}：${Array.join(Array.map(changes, changed), "；")}`,
  TicketDeleted: ({ ticket }) => `刪除工單 ${ticket}`,
  TicketsMerged: ({ ticket, merged }) => `將工單 ${format.list(merged)} 合併到工單 ${ticket}`,
  TicketSplit: ({ ticket, into }) => `將工單 ${ticket} 的部分訊息拆分為新工單 ${into}`,
  TicketMessageEdited: ({ ticket }) => `修改工單 ${ticket} 中的一則訊息`,
  TicketMessageDeleted: ({ ticket }) => `刪除工單 ${ticket} 中的一則訊息`,
  TicketRuled: ({ rule, ticket }) => `對工單 ${ticket} 執行了規則「${rule}」`,
  TicketPlanned: ({ ticket }) => `為工單 ${ticket} 安排了預定操作`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `執行了工單 ${ticket} 的預定操作`,
      dropped: `取消了工單 ${ticket} 的預定操作`,
      failed: `工單 ${ticket} 的預定操作失敗`,
    })[state],
  TicketJudged: ({ ticket }) => `評價了工單 ${ticket} 的協助`,
  TicketClosed: ({ ticket }) => `關閉工單 ${ticket}`,
  AccountCreated: () => "建立帳戶",
  AccountClosed: () => "關閉帳戶",
  ProfileChanged: () => "修改帳戶資料",
  EmailChanged: ({ email }) => `將電子郵件地址改為 ${email}`,
  EmailVerified: () => "驗證電子郵件地址",
  TaxIdConfirmed: ({ taxId }) => `稅務機關確認稅號 ${taxId} 有效`,
  TaxIdUnknown: ({ taxId }) => `稅務機關查無稅號 ${taxId}`,
  PasswordChanged: () => "變更密碼",
  PasswordResetRequested: () => "申請重設密碼",
  TotpEnabled: () => "開啟兩步驟驗證",
  TotpDisabled: () => "關閉兩步驟驗證",
  SignedIn: () => "登入",
  SignInFailed: () => "登入失敗",
  ActingBegun: () => "開始代客戶操作",
  RecordSaved: ({ record, name }) => `儲存${records[record]} ${name}`,
  RecordDeleted: ({ record, name }) => `刪除${records[record]} ${name}`,
  TextReworded: ({ language, text }) => `更改了頁面文字（${endonyms[language]}）：${text}`,
  RecordsArranged: ({ record }) => `調整順序：${records[record]}`,
  UnionRulesAdded: ({ rules }) => `為歐盟新增了 ${format.number(rules)} 條稅務規則`,
  TaxRateChanged: ({ before, country, rate }) =>
    `${format.country(country)}的稅率由 ${format.rate(before)} 變為 ${format.rate(rate)}`,
  JobRetried: ({ task, subject }) => `重試失敗的工作：${vocabulary.task[task]}（${subject}）`,
  JobDismissed: ({ task, subject }) => `放棄失敗的工作：${vocabulary.task[task]}（${subject}）`,
  DailyWorkOrdered: () => "手動啟動每日工作",
  DailyWorkDone: ({ failures }) =>
    failures === 0 ? "完成每日工作" : `完成每日工作，其中 ${format.number(failures)} 項失敗`,
});

export const installation: Messages["installation"] = {
  full: "完整存取權限",
  support: "技術支援",
  billing: "帳單與付款",
  onHold: "擱置",
  inProgress: "處理中",
};
