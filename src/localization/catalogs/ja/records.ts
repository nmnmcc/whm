import { Array } from "effect";

import type { RecordKind, TicketChange } from "#domain/Activity";
import { endonyms } from "#domain/Language";

import type { Messages } from "../../Messages.ts";
import { vocabulary } from "./vocabulary.ts";

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `${company} – 請求書 ${number}`,
  named: (name, domain) => `${name}（${domain}）`,
  during: (what, period) => `${what}　${period}`,
  worked: (what, hours, rate) => `${what}（${hours} 時間 × ${rate}）`,
  option: (name, choice) => `${name}：${choice}`,
  setupFee: (name) => `${name}　初期費用`,
  promotion: (code, name) => `プロモーション ${code}　${name}`,
  registration: (domain, n) => `ドメイン登録 ${domain}（${n.text}年）`,
  transfer: (domain, n) => `ドメイン移管 ${domain}（${n.text}年延長）`,
  renewal: (domain, n) => `ドメイン更新 ${domain}（${n.text}年）`,
  change: (from, to) => `${from} から ${to} への変更`,
  changedOptions: (name) => `${name} のオプション変更`,
  quote: (number, subject) => `見積書 ${number}：${subject}`,
  times: (count, what) => `${what} × ${count}`,
  deposit: (share, what) => `${what}（前払い金 ${share}）`,
  rest: (share, what) => `${what}（残金 ${share}）`,
  lateFee: "支払遅延手数料",
  funds: "アカウント残高のチャージ",
  refunded: "お支払いの返金",
  withdrawn: "請求書の取消",
  replaced: "別の請求書への差し替え",
  paidLate: "お支払いの遅延",
  neverPaid: "未入金",
  serviceEnds: "サービスの終了",
  notRenewed: "ドメインの更新なし",
  changeWithdrawn: "変更の取下げ",
  orderWithdrawn: "注文の取消",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "お支払い期限を過ぎているため",
  Staff: ({ note }) => (note === "" ? "当社スタッフの判断によるため" : note),
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `請求書 ${number} の支払いに充当`,
  Overpaid: ({ invoice: number }) => `請求書 ${number} の過払い分`,
  FundsAdded: ({ invoice: number }) => `請求書 ${number} によるチャージ`,
  Received: ({ payment }) => `入金 ${payment}`,
  PaidOut: ({ payment }) => `出金 ${payment}`,
  InvoiceCancelled: ({ invoice: number }) => `請求書 ${number} の取消による返還`,
  InvoiceReduced: ({ invoice: number }) => `請求書 ${number} の減額による返還`,
  PaymentCredited: ({ payment }) => `支払い ${payment} の残高への返金`,
  RefundTaken: ({ refund }) => `返金 ${refund} に伴う差引き`,
  PaymentStruck: ({ payment }) => `支払い ${payment} の記録取消`,
  WrittenOff: ({ refund }) => `償却：返金 ${refund} に使用済みの残高が含まれていたため`,
  Downgraded: ({ service }) => `${service} の未使用期間分`,
  Commission: () => "アフィリエイト報酬",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  addon: "追加オプション",
  admin: "管理者",
  affiliate: "アフィリエイト",
  announcement: "お知らせ",
  apiKey: "API キー",
  article: "記事",
  authority: "税務当局",
  billable: "請求項目",
  cannedReply: "定型文",
  category: "カテゴリー",
  contact: "連絡先",
  currency: "通貨",
  customer: "顧客",
  customerGroup: "顧客グループ",
  department: "部署",
  download: "ダウンロード",
  gateway: "お支払い方法",
  mailAccount: "メールアカウント",
  mailFilter: "メールフィルター",
  networkIssue: "ネットワーク障害情報",
  optionGroup: "オプショングループ",
  picture: "画像",
  product: "商品",
  productGroup: "商品グループ",
  promotion: "プロモーション",
  quote: "見積書",
  registrar: "レジストラ",
  role: "役割",
  server: "サーバー",
  serverGroup: "サーバーグループ",
  settings: "設定",
  taxRule: "税規則",
  template: "メールテンプレート",
  ticketRule: "お問い合わせのルール",
  ticketStatus: "お問い合わせのステータス",
  tld: "ドメイン拡張子",
};

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `${format.money(total)} の請求書の下書きを作成`,
  DraftEdited: () => "請求書の下書きを編集",
  DraftCancelled: () => "請求書の下書きを取消",
  InvoiceCreated: ({ invoice: number, total }) => `請求書 ${number}（${format.money(total)}）を作成`,
  InvoiceIssued: ({ invoice: number }) => `請求書 ${number} を発行`,
  InvoiceEdited: ({ invoice: number }) => `請求書 ${number} を編集`,
  InvoiceReduced: ({ invoice: number }) => `請求書 ${number} から明細を削除`,
  InvoiceCancelled: ({ invoice: number }) => `請求書 ${number} を取消`,
  InvoicePaid: ({ invoice: number }) => `請求書 ${number} の支払いが完了`,
  LateFeeAdded: ({ invoice: number, fee }) => `請求書 ${number} に遅延手数料 ${format.money(fee)} を追加`,
  InvoiceDeferred: ({ invoice: number, due }) => `請求書 ${number} の支払期限を ${format.day(due)} まで延長`,
  InvoiceReplaced: ({ invoice: number, by }) => `請求書 ${number} を ${by} に差し替え`,
  InvoiceHeld: ({ invoice: number, hold }) => `請求書 ${number} を保留：${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `請求書 ${number} の保留を解除`,
  InvoiceReopened: ({ invoice: number }) => `請求書 ${number} が再び未払いに`,
  CreditNoteIssued: ({ invoice: number, note, total }) =>
    `請求書 ${number} に対する返還請求書 ${note}（${format.money(total)}）を発行`,
  DebitNoteIssued: ({ invoice: number, note, total }) =>
    `請求書 ${number} に対する追加請求書 ${note}（${format.money(total)}）を発行`,
  PaymentStruck: ({ invoice: number, amount, reference }) =>
    `請求書 ${number} の支払い ${reference}（${format.money(amount)}）の記録を取消`,
  NumberAdvanced: ({ document, number }) => `次の番号を設定：${vocabulary.documentKind[document]} ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `請求書 ${number} に対する ${format.money(amount)} を ${gateway} で受領（${reference}）`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `請求書 ${number} の支払い ${reference} のうち ${format.money(amount)} を返金`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `請求書 ${number} の支払い ${reference} のうち ${format.money(amount)} を残高に振替`,
  ChargeFailed: ({ invoice: number, gateway, reason }) =>
    `${gateway} による請求書 ${number} の自動決済に失敗：${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `${gateway} で請求書のない ${format.money(amount)} を受領（${reference}）`,
  MoneyPaidOut: ({ amount, gateway, reference }) =>
    `${gateway} で顧客に ${format.money(amount)} を出金（${reference}）`,
  MoneyReturned: ({ amount, reference }) => `入金 ${reference} のうち請求書のない ${format.money(amount)} を返金`,
  MoneyStruck: ({ amount, reference }) => `入出金 ${reference} の ${format.money(amount)} の記録を取消`,
  TransactionEdited: ({ reference }) => `入出金 ${reference} を編集`,
  InvoicesGathered: ({ amount, invoices }) => `${invoices} を ${format.money(amount)} の 1 回払いにまとめました`,
  PaymentMissing: ({ invoice: number }) => `請求書 ${number} の入金が期日までに確認できませんでした`,
  CreditAdjusted: ({ amount, note }) => `残高を ${format.money(amount)} 調整：${note}`,
  PayMethodKept: ({ label }) => `お支払い方法 ${label} を保存`,
  PayMethodPreferred: ({ label }) => `自動決済に使うお支払い方法を ${label} に変更`,
  PayMethodRemoved: ({ label }) => `お支払い方法 ${label} を削除`,
  OrderPlaced: ({ order }) => `注文 ${order} を受付`,
  OrderAccepted: ({ order }) => `注文 ${order} を承認`,
  OrderCancelled: ({ order }) => `注文 ${order} を取消`,
  OrderMarkedFraud: ({ order }) => `注文 ${order} を不正注文として処理`,
  ServiceEdited: ({ service }) => `サービス ${service} を編集`,
  ServicePasswordShown: ({ service }) => `サービス ${service} のパスワードを表示`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `サービス ${service} を開設`,
      suspend: `サービス ${service} を停止`,
      unsuspend: `サービス ${service} の停止を解除`,
      terminate: `サービス ${service} を削除`,
      change: `コントロールパネルでサービス ${service} のプランを変更`,
      password: `サービス ${service} のパスワードを変更`,
      login: `サービス ${service} のコントロールパネルにログイン`,
      start: `サービス ${service} のマシンを起動`,
      shutdown: `サービス ${service} のマシンをシャットダウン`,
      reboot: `サービス ${service} のマシンを再起動`,
      reinstall: `サービス ${service} のマシンを再インストール`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `サービス ${service} の即時解約を申請`,
      end_of_period: `サービス ${service} の期間満了時の解約を申請`,
    })[kind],
  CancellationDismissed: ({ service }) => `サービス ${service} の解約申請を取下げ`,
  DueDayMoved: ({ service, due }) => `サービス ${service} の新しい支払期限 ${format.day(due)} までの日数を請求`,
  UpgradeApplied: ({ service }) => `サービス ${service} のプランを変更`,
  AddonOrdered: ({ service, addon }) => `サービス ${service} に追加オプション ${addon} を注文`,
  ServiceTakenOver: ({ service }) => `サービス ${service} をサーバーから取り込み`,
  ServiceLost: ({ service }) => `サーバーにアカウントがなくなったサービス ${service} を終了`,
  ServiceCorrected: ({ service }) => `サービス ${service} をサーバーの情報に合わせて修正`,
  DomainEdited: ({ domain }) => `ドメイン ${format.host(domain)} を編集`,
  DomainActed: ({ domain, action }) =>
    ({
      register: `ドメイン ${format.host(domain)} を登録`,
      transfer: `ドメイン ${format.host(domain)} の移管を開始`,
      renew: `ドメイン ${format.host(domain)} を更新`,
      sync: `ドメイン ${format.host(domain)} をレジストラと同期`,
      nameservers: `ドメイン ${format.host(domain)} のネームサーバーを変更`,
      lock: `ドメイン ${format.host(domain)} の移管をロック`,
      unlock: `ドメイン ${format.host(domain)} の移管ロックを解除`,
      authCode: `ドメイン ${format.host(domain)} の認証コードを取得`,
    })[action],
  AutoRenewChanged: ({ domain, on }) => `ドメイン ${format.host(domain)} の自動更新を${on ? "有効化" : "無効化"}`,
  AffiliateJoined: () => "アフィリエイトプログラムに参加",
  CommissionPaid: ({ amount }) => `報酬 ${format.money(amount)} を残高に振替`,
  CommissionApproved: ({ amount }) => `報酬 ${format.money(amount)} を承認`,
  CommissionReversed: ({ amount }) => `報酬 ${format.money(amount)} を取消`,
  CommissionSettled: ({ amount, reference }) => `報酬 ${format.money(amount)} の支払いを記録（${reference}）`,
  QuoteDelivered: ({ quote }) => `見積書 ${quote} を送付`,
  QuoteAccepted: ({ quote, invoice: number }) => `見積書 ${quote} を承諾（請求書 ${number}）`,
  QuoteDeclined: ({ quote }) => `見積書 ${quote} を辞退`,
  QuoteHeld: ({ quote }) => `見積書 ${quote} を保留`,
  QuoteWithdrawn: ({ quote }) => `見積書 ${quote} を取り下げ`,
  MessageSent: ({ subject, customers }) => `メッセージ「${subject}」を ${format.number(customers)} 件の顧客に送信`,
  TicketOpened: ({ ticket }) => `お問い合わせ ${ticket} を作成`,
  TicketReplied: ({ ticket }) => `お問い合わせ ${ticket} に返信`,
  TicketNoted: ({ ticket }) => `お問い合わせ ${ticket} に内部メモを追加`,
  TicketMailAdmitted: ({ sender, ticket }) => `${sender} からのメールをお問い合わせ ${ticket} に追加`,
  TicketMailDismissed: ({ sender, ticket }) => `お問い合わせ ${ticket} に届いた ${sender} からのメールを破棄`,
  TicketEdited: ({ ticket, changes }) =>
    `お問い合わせ ${ticket} を編集：${Array.join(Array.map(changes, changed), "、")}`,
  TicketDeleted: ({ ticket }) => `お問い合わせ ${ticket} を削除`,
  TicketsMerged: ({ ticket, merged }) => `${format.list(merged)} をお問い合わせ ${ticket} に統合`,
  TicketSplit: ({ ticket, into }) => `お問い合わせ ${ticket} のメッセージを新しいお問い合わせ ${into} に分割`,
  TicketMessageEdited: ({ ticket }) => `お問い合わせ ${ticket} のメッセージを編集`,
  TicketMessageDeleted: ({ ticket }) => `お問い合わせ ${ticket} のメッセージを削除`,
  TicketRuled: ({ rule, ticket }) => `お問い合わせ ${ticket} にルール「${rule}」を適用`,
  TicketPlanned: ({ ticket }) => `お問い合わせ ${ticket} に操作を予定`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `お問い合わせ ${ticket} に予定した操作を実行`,
      dropped: `お問い合わせ ${ticket} に予定した操作を取り消し`,
      failed: `お問い合わせ ${ticket} に予定した操作に失敗`,
    })[state],
  TicketJudged: ({ ticket }) => `お問い合わせ ${ticket} の対応を評価`,
  TicketClosed: ({ ticket }) => `お問い合わせ ${ticket} を終了`,
  AccountCreated: () => "アカウントを作成",
  AccountClosed: () => "アカウントを閉鎖",
  ProfileChanged: () => "アカウント情報を変更",
  EmailChanged: ({ email }) => `メールアドレスを ${email} に変更`,
  EmailVerified: () => "メールアドレスを確認",
  TaxIdConfirmed: ({ taxId }) => `税務当局が番号 ${taxId} を有効と確認`,
  TaxIdUnknown: ({ taxId }) => `番号 ${taxId} は税務当局に登録なし`,
  PasswordChanged: () => "パスワードを変更",
  PasswordResetRequested: () => "パスワードの再設定を申請",
  TotpEnabled: () => "2 段階認証を有効化",
  TotpDisabled: () => "2 段階認証を無効化",
  SignedIn: () => "ログイン",
  SignInFailed: () => "ログインに失敗",
  ActingBegun: () => "顧客の代理操作を開始",
  RecordSaved: ({ record, name }) => `${records[record]}「${name}」を保存`,
  ServerEntered: ({ name }) => `サーバー「${name}」のコントロールパネルにログイン`,
  RecordDeleted: ({ record, name }) => `${records[record]}「${name}」を削除`,
  TextReworded: ({ language, text }) => `ページの文言を変更しました（${endonyms[language]}）：${text}`,
  RecordsArranged: ({ record }) => `並び順を変更：${records[record]}`,
  UnionRulesAdded: ({ rules }) => `EU 向けの税率ルールを ${format.number(rules)} 件追加`,
  TaxRateChanged: ({ before, country, rate }) =>
    `${format.country(country)}の税率を ${format.rate(before)} から ${format.rate(rate)} に変更`,
  JobRetried: ({ task, subject }) => `失敗した処理を再実行：${vocabulary.task[task]}（${subject}）`,
  JobDismissed: ({ task, subject }) => `失敗した処理を破棄：${vocabulary.task[task]}（${subject}）`,
  DailyWorkOrdered: () => "日次処理を手動で開始",
  DailyWorkDone: ({ failures }) =>
    failures === 0 ? "日次処理を完了" : `日次処理を完了（${format.number(failures)} 件失敗）`,
});

export const installation: Messages["installation"] = {
  full: "フルアクセス",
  support: "サポート",
  billing: "お支払い",
  onHold: "保留",
  inProgress: "対応中",
};

export const handWork: Messages["handWork"] = {
  subject: (action, service) =>
    ({
      create: `要セットアップ：${service}`,
      suspend: `要停止：${service}`,
      unsuspend: `要再開：${service}`,
      terminate: `要削除：${service}`,
      change: `要変更：${service}`,
    })[action],
  note: "このサービスにはコントロールパネルがないため、wsctl はサーバー上でこの作業を行っていません。サービスのページの内容に従って手作業で行い、その後お客様に返信するか、チケットをクローズしてください。",
};
