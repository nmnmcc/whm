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
  browser === null || system === null ? (browser ?? system ?? "不明な端末") : `${system} の ${browser}`;

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `${company} – 請求書 ${number}`,
  keeping: (company) => `${company} – お支払い方法`,
  onward: "決済サービスへ進む",
  named: (name, domain) => `${name}（${domain}）`,
  during: (what, period) => `${what}　${period}`,
  worked: (what, hours, rate) => `${what}（${hours} 時間 × ${rate}）`,
  projectTask: (project, task) => `${project}：${task}`,
  option: (name, choice) => `${name}：${choice}`,
  setupFee: (name) => `${name}　初期費用`,
  unused: (name) => `${name}（未使用の日数）`,
  promotion: (code, name) => `プロモーション ${code}　${name}`,
  registration: (domain, n) => `ドメイン登録 ${domain}（${n.text}年）`,
  transfer: (domain, n) => `ドメイン移管 ${domain}（${n.text}年延長）`,
  renewal: (domain, n) => `ドメイン更新 ${domain}（${n.text}年）`,
  forYears: {
    register: (n) => `新規登録（${n.text}年）`,
    transfer: (n) => `移管（${n.text}年延長）`,
  },
  change: (from, to) => `${from} から ${to} への変更`,
  changedOptions: (name) => `${name} のオプション変更`,
  priceThen: (price, cycle) => `以後の料金：${price}、${cycle}`,
  serviceGoesOn: (name) => `${name}の更新`,
  domainGoesOn: "更新",
  usage: (metric, what) => `${metric}：${what}`,
  used: {
    average: (used, included) => `1 日あたりの平均：${used}${included === null ? "" : `（うち ${included} まで無料）`}`,
    sum: (used, included) => `使用量：${used}${included === null ? "" : `（うち ${included} まで無料）`}`,
  },
  charged: (quantity, price, part, amount) =>
    `${quantity} × ${price}${part === null ? "" : ` × 月の ${part}`} = ${amount}`,
  quote: (number, subject) => `見積書 ${number}：${subject}`,
  deposit: (share, what) => `${what}（前払い金 ${share}）`,
  rest: (share, what) => `${what}（残金 ${share}）`,
  lateFee: "支払遅延手数料",
  late: {
    grace: (domain) => `${domain} の期限後更新の手数料`,
    redemption: (domain) => `${domain} の請戻手数料`,
  },
  funds: "アカウント残高のチャージ",
  refunded: "お支払いの返金",
  withdrawn: "請求書の取消",
  replaced: "別の請求書への差し替え",
  taxIdConfirmed: "VAT 番号の確認によるリバースチャージの適用",
  paidLate: "お支払いの遅延",
  neverPaid: "未入金",
  waived: "残額の免除",
  serviceEnds: "サービスの終了",
  handedOver: "別のお客様への移管",
  paused: "停止期間中は請求しないため",
  notRenewed: "ドメインの更新なし",
  extraEnds: "ドメインの追加オプションを終了",
  changeWithdrawn: "変更の取下げ",
  orderWithdrawn: "注文の取消",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "支払期限超過",
  WithParent: () => "対象のサービスが停止中",
  Limit: () => "今月の使用料金が上限に到達",
  Staff: ({ note }) => (note === "" ? "スタッフの判断" : note),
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
  OrderWithdrawn: ({ order }) => `取り消された注文 ${order} のお支払い分`,
  RefundTaken: ({ refund }) => `返金 ${refund} に伴う差引き`,
  PaymentStruck: ({ payment }) => `支払い ${payment} の記録取消`,
  WrittenOff: ({ refund }) => `償却：返金 ${refund} に使用済みの残高が含まれていたため`,
  Downgraded: ({ service }) => `${service} の未使用期間分`,
  Commission: () => "アフィリエイト報酬",
  PayoutRequested: () => "銀行口座への出金予定",
  PayoutReturned: () => "出金の取りやめ",
  Imported: () => "以前のシステムからの引き継ぎ",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

/** The same for a project. */
const projectChanged = ({ field, from, to }: ProjectChange): string =>
  `${vocabulary.projectField[field]}：${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  admin: "管理者",
  affiliate: "アフィリエイト",
  announcement: "お知らせ",
  apiKey: "API キー",
  article: "記事",
  block: "ブロックルール",
  trustedNetwork: "許可したネットワーク",
  identity_provider: "ログイン用サービス",
  captcha: "ボット対策",
  application: "アプリケーション",
  accessPoint: "Peppol アクセスポイント",
  authority: "税務当局",
  staffNote: "メモ",
  calendarEvent: "予定",
  campaign: "キャンペーン",
  cannedReply: "定型文",
  category: "カテゴリー",
  contact: "連絡先",
  currency: "通貨",
  customer: "顧客",
  customerGroup: "顧客グループ",
  department: "部署",
  dispatch: "定期送信",
  domain: "ドメイン",
  followUp: "フォローアップメール",
  extensionCategory: "拡張子のカテゴリ",
  field: "カスタム項目",
  download: "ダウンロード",
  export: "エクスポート",
  gateway: "決済サービス",
  hook: "通知",
  mailAccount: "メールアカウント",
  mailFilter: "メールフィルター",
  networkIssue: "ネットワーク障害情報",
  optionGroup: "オプショングループ",
  order: "注文",
  plugin: "プラグイン",
  picture: "画像",
  product: "商品",
  productGroup: "商品グループ",
  projectStatus: "プロジェクトのステータス",
  promotion: "プロモーション",
  quote: "見積書",
  registrar: "レジストラ",
  role: "役割",
  savedView: "ビュー",
  server: "サーバー",
  serverGroup: "サーバーグループ",
  service: "サービス",
  store: "バケット",
  settings: "設定",
  taskList: "タスクリスト",
  taxRule: "税規則",
  template: "メールテンプレート",
  ticketRule: "お問い合わせのルール",
  ticketStatus: "お問い合わせのステータス",
  tld: "ドメイン拡張子",
  user: "ユーザー",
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
  Array.isReadonlyArrayEmpty(notices) ? "なし" : list(Array.map(notices, (notice) => vocabulary.signInNotice[notice]));

const allowed = (format: Format, permissions: ReadonlyArray<ContactPermission>) =>
  format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]));

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `${format.money(total)} の請求書の下書きを作成`,
  DraftDeleted: ({ total }) => `${format.money(total)} の請求書の下書きを削除`,
  DraftEdited: () => "請求書の下書きを編集",
  DraftCancelled: () => "請求書の下書きを取消",
  InvoiceCreated: ({ invoice: number, total }) => `請求書 ${number}（${format.money(total)}）を作成`,
  InvoiceIssued: ({ invoice: number }) => `請求書 ${number} を発行`,
  InvoiceEdited: ({ invoice: number }) => `請求書 ${number} を編集`,
  InvoiceReduced: ({ invoice: number }) => `請求書 ${number} から明細を削除`,
  InvoiceCancelled: ({ invoice: number }) => `請求書 ${number} を取消`,
  InvoicePaid: ({ invoice: number }) => `請求書 ${number} の支払いが完了`,
  LateFeeAdded: ({ invoice: number, fee }) => `請求書 ${number} に延滞料 ${format.money(fee)} を追加`,
  InvoiceDeferred: ({ invoice: number, due }) => `請求書 ${number} の支払期限を ${format.day(due)} まで延長`,
  InvoiceResent: ({ invoice: number }) => `請求書 ${number} を再送信`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === ""
      ? `請求書 ${number} の決済サービスの指定を解除`
      : `請求書 ${number} の決済サービスを ${gateway} に指定`,
  InvoiceReplaced: ({ invoice: number, by }) => `請求書 ${number} を ${by} に差し替え`,
  InvoiceHeld: ({ invoice: number, hold }) => `請求書 ${number} を保留：${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `請求書 ${number} の保留を解除`,
  InvoiceReopened: ({ invoice: number }) => `請求書 ${number} を未払いに戻す`,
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
  PaymentBegun: ({ invoice: number, gateway, amount }) =>
    `${gateway} で請求書 ${number} の支払い（${format.money(amount)}）を開始`,
  PaymentFailed: ({ invoice: number, gateway, reason }) =>
    `${gateway} による請求書 ${number} の支払いに失敗：${reason}`,
  ChargeFailed: ({ invoice: number, gateway, method, amount, reason }) =>
    `${gateway}${method === "" ? "" : `（${method}）`} による請求書 ${number}（${format.money(amount)}）の自動決済に失敗：${reason}`,
  RefundFailed: ({ gateway, payment, refund, reason }) =>
    `${gateway} による支払い ${payment} の返金（${refund}）に失敗：${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `${gateway} で請求書のない ${format.money(amount)} を受領（${reference}）`,
  MoneyPaidOut: ({ amount, gateway, reference }) =>
    `${gateway} で顧客に ${format.money(amount)} を出金（${reference}）`,
  MoneyReturned: ({ amount, reference }) => `入金 ${reference} のうち請求書のない ${format.money(amount)} を返金`,
  MoneyStruck: ({ amount, reference }) => `入出金 ${reference} の ${format.money(amount)} の記録を取消`,
  TransactionEdited: ({ reference }) => `入出金 ${reference} を編集`,
  BankStatementRead: ({ account, count }) => `${account} の銀行明細を取り込み（新しい入金 ${format.number(count)} 件）`,
  BankEntriesIgnored: ({ count }) => `銀行の入金 ${format.number(count)} 件を対象外に設定`,
  BankEntriesReopened: ({ count }) => `銀行の入金 ${format.number(count)} 件を未照合に戻す`,
  InvoicesGathered: ({ amount, invoices }) => `${invoices} を ${format.money(amount)} の 1 回払いに統合`,
  PaymentLinkMade: ({ amount, invoices, recipient, until }) =>
    recipient === null
      ? `${invoices} の支払いリンクを作成：${format.money(amount)}、${format.day(until)}まで有効`
      : `${invoices} の支払いリンクを ${recipient} に送信：${format.money(amount)}、${format.day(until)}まで有効`,
  PaymentLinkWithdrawn: ({ invoices, recipient }) =>
    recipient === null
      ? `${invoices} の支払いリンクを取り消し`
      : `${recipient} に送った ${invoices} の支払いリンクを取り消し`,
  MethodLinkSent: ({ recipient, until }) =>
    `お支払い方法の登録リンクを ${recipient} に送信、${format.day(until)}まで有効`,
  MethodLinkWithdrawn: ({ recipient }) => `${recipient} に送ったお支払い方法の登録リンクを取り消し`,
  PaymentReminded: ({ amount, invoices }) => `${invoices} の支払いを依頼：残額 ${format.money(amount)}`,
  PaymentMissing: ({ invoice: number }) => `請求書 ${number} の入金が期日までに未着`,
  CreditAdjusted: ({ amount, note }) => `残高を ${format.money(amount)} 調整：${note}`,
  StatementSent: ({ span }) => `${format.span(span)} の取引明細書を送信`,
  StatementSendingChosen: ({ every }) =>
    every === null
      ? "取引明細書の定期送信を停止"
      : every === "monthly"
        ? "取引明細書の送信を毎月に設定"
        : "取引明細書の送信を四半期ごとに設定",
  CustomerDataExported: ({ parts }) =>
    `アカウントのデータを書き出し：${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `お支払い方法 ${label} を保存`,
  PayMethodsArranged: ({ methods }) => `お支払い方法の決済順を変更：${format.list(methods)}`,
  ChargingChosen: () => "請求書の自動決済の設定を変更",
  PayMethodRemoved: ({ label }) => `お支払い方法 ${label} を削除`,
  PayMethodChanged: ({ label }) => `お支払い方法 ${label} を変更`,
  PayMethodLapsed: ({ label }) => `決済できなくなったお支払い方法 ${label} を削除`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `顧客が支払い ${payment} のうち ${format.money(amount)} に異議申し立て（${reference}）`,
  DisputeChanged: ({ reference, state }) => `異議申し立て ${reference}：${vocabulary.disputeState[state]}`,
  DeliveryChanged: ({ correction, invoice: number, state }) =>
    correction === null
      ? `Peppol での請求書 ${number}：${vocabulary.deliveryState[state]}`
      : `Peppol での請求書 ${number} に対する${vocabulary.documentKind[correction.kind]} ${correction.number}：${vocabulary.deliveryState[state]}`,
  DisputeAnswered: ({ reference, isSubmitted }) =>
    isSubmitted ? `異議申し立て ${reference} の証拠を提出` : `異議申し立て ${reference} の証拠を作成`,
  DisputeAccepted: ({ reference }) => `異議申し立て ${reference} を受け入れ`,
  OrderPlaced: ({ order }) => `注文 ${order} を受付`,
  OrderAccepted: ({ order }) => `注文 ${order} を承認`,
  OrderCancelled: ({ cause, order }) =>
    cause === undefined ? `注文 ${order} を取消` : `注文 ${order} を取消：${vocabulary.refusalReason[cause]}`,
  OrderMarkedFraud: ({ order }) => `注文 ${order} を不正注文として処理`,
  OrderReopened: ({ order }) => `注文 ${order} を処理待ちに戻す`,
  OrderNoted: ({ order }) => `注文 ${order} の備考を変更`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `注文 ${order} のラベルを解除` : `注文 ${order} にラベル「${label}」を設定`,
  OrderLabelsSaved: ({ labels }) =>
    Array.isReadonlyArrayEmpty(labels) ? "注文ラベルをすべて削除" : `注文ラベルを変更：${format.list(labels)}`,
  OrderReferred: ({ order, affiliate }) => `注文 ${order} の紹介者を「${affiliate}」に設定`,
  OrderNotReferred: ({ order }) => `注文 ${order} の紹介者を解除`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `注文 ${order} の取消により、請求書 ${number} の ${format.money(amount)} を残高に振替`,
  ServiceEdited: ({ service }) => `サービス ${service} を編集`,
  ServicePasswordShown: ({ service }) => `サービス ${service} のパスワードを表示`,
  ServiceFieldPasswordShown: ({ field, service }) => `サービス ${service} の「${field}」のパスワードを表示`,
  MailboxMade: ({ service, address }) => `サービス ${service} のメールボックス ${address} を作成`,
  MailboxChanged: ({ service, address }) => `サービス ${service} のメールボックス ${address} を変更`,
  MailboxRemoved: ({ service, address }) => `サービス ${service} のメールボックス ${address} を削除`,
  SiteForwardsChanged: ({ service }) => `サービス ${service} のメール転送を変更`,
  SiteBackupOrdered: ({ service }) => `サービス ${service} のバックアップを指示`,
  SiteBackupFailed: ({ service }) => `サービス ${service} のバックアップに失敗`,
  SiteRestoreOrdered: ({ madeAt, service }) =>
    `サービス ${service} を ${format.moment(madeAt)} のバックアップから復元するよう指示`,
  SiteRestored: ({ madeAt, service }) => `サービス ${service} を ${format.moment(madeAt)} のバックアップから復元`,
  SiteRestoreFailed: ({ madeAt, service }) =>
    `サービス ${service} の ${format.moment(madeAt)} のバックアップからの復元に失敗`,
  UnmatchedMailChanged: ({ service }) => `サービス ${service} の未登録アドレス宛てメールの扱いを変更`,
  AddressNamed: ({ address, name, service }) =>
    name === null
      ? `サービス ${service} の ${address} の逆引き DNS を既定に戻す`
      : `サービス ${service} の ${address} の逆引き DNS を ${name} に設定`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `サービス ${service} を開設`,
      suspend: `サービス ${service} を停止`,
      unsuspend: `サービス ${service} を再開`,
      terminate: `サービス ${service} を削除`,
      change: `コントロールパネルでサービス ${service} のプランを変更`,
      password: `サービス ${service} のパスワードを変更`,
      login: `サービス ${service} のコントロールパネルにログイン`,
      start: `サービス ${service} のマシンを起動`,
      shutdown: `サービス ${service} のマシンをシャットダウン`,
      reboot: `サービス ${service} のマシンを再起動`,
      reinstall: `サービス ${service} のマシンを再インストール`,
    })[action],
  ForwardConsentAsked: ({ to }) => `${to} にメール転送への同意を依頼`,
  ForwardConsentGiven: ({ by }) => `${by} がメール転送に同意`,
  ForwardConsentDeclined: ({ by }) => `${by} がメール転送を拒否`,
  PassGiven: ({ service, to, until }) =>
    `${service} のコントロールパネルへのリンクを ${to} に送信（有効期限 ${format.moment(until)}）`,
  PassWithdrawn: ({ service, to }) => `${to} による ${service} のコントロールパネルへのアクセスを終了`,
  PassUsed: ({ by, service }) => `${by} 宛てのリンクで ${service} のコントロールパネルにログイン`,
  CancellationRequested: ({ endsOn, service }) => `サービス ${service} の終了日を ${format.day(endsOn)} に設定`,
  CancellationDismissed: ({ service }) => `サービス ${service} の解約申請を取下げ`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `サービス ${service} の使用料金の上限を解除`
      : `サービス ${service} の使用料金の上限を月額 ${format.money(limit)} に設定`,
  UsageReported: ({ service }) => `サービス ${service} の使用量を報告`,
  DueDayMoved: ({ service, due }) => `サービス ${service} を新しい支払期限 ${format.day(due)} まで請求`,
  UpgradeApplied: ({ service }) => `サービス ${service} のプランを変更`,
  ChangePlanned: ({ service, startsOn }) => `サービス ${service} の ${format.day(startsOn)} からのプラン変更を予定`,
  ChangeWithdrawn: ({ service }) => `サービス ${service} の変更を取下げ`,
  ServiceTakenOver: ({ service }) => `サービス ${service} をサーバーから取り込み`,
  ServiceLost: ({ service }) => `サーバーにアカウントがなくなったサービス ${service} を終了`,
  ServiceCorrected: ({ service }) => `サービス ${service} をサーバーの情報に合わせて修正`,
  ServiceEntered: ({ service }) => `サービス ${service} を手動で登録`,
  ServiceHandedOver: ({ service, from, to }) => `サービス ${service} を ${from} から ${to} へ移管`,
  PricesChanged: ({ of, count, day }) =>
    `${format.day(day)} からの${of === "Services" ? "サービス" : "ドメイン"} ${format.number(count)} 件の新しい料金を予定`,
  PriceChangeWithdrawn: ({ of, count, day }) =>
    `${format.day(day)} からの${of === "Services" ? "サービス" : "ドメイン"} ${format.number(count)} 件の新しい料金を取り消し`,
  DomainEdited: ({ domain }) => `ドメイン ${format.host(domain)} を編集`,
  TransferPrepared: ({ domain }) => `${format.host(domain)} の認証コードを追加`,
  DomainEntered: ({ domain }) => `ドメイン ${format.host(domain)} を手動で登録`,
  DomainHandedOver: ({ domain, from, to }) => `ドメイン ${format.host(domain)} を ${from} から ${to} へ移管`,
  DomainOffered: ({ domain, to, until }) =>
    `${to} にドメイン ${format.host(domain)} の譲渡を申し出（${format.day(until)}まで）`,
  DomainOfferWithdrawn: ({ domain, to }) => `${to} へのドメイン ${format.host(domain)} の譲渡の申し出を取り消し`,
  DomainOfferDeclined: ({ domain, to }) => `ドメイン ${format.host(domain)} の譲受を辞退：${to}`,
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
      contacts: `ドメイン ${format.host(domain)} の連絡先を変更`,
      verification: `ドメイン ${format.host(domain)} の登録者にメールアドレスの確認を依頼`,
      records: `ドメイン ${format.host(domain)} の DNS レコードを変更`,
      forwards: `ドメイン ${format.host(domain)} のメール転送を変更`,
      idProtection: `ドメイン ${format.host(domain)} の登録者情報の非公開を設定`,
      hosts: `ドメイン ${format.host(domain)} のネームサーバー名の登録を変更`,
      sign: `${format.host(domain)} の DNSSEC を有効化`,
      unsign: `${format.host(domain)} の DNSSEC を無効化`,
      release: `ドメイン ${format.host(domain)} をほかのレジストラに引き渡し`,
      removal: `ドメイン ${format.host(domain)} の削除を依頼`,
    })[action],
  ZoneChanged: ({ domain, ...change }) => {
    const { named, way } = outlineOf(change);
    const what = listed(format, named);
    return {
      added: `ドメイン ${format.host(domain)} の DNS レコードを追加：${what}`,
      removed: `ドメイン ${format.host(domain)} の DNS レコードを削除：${what}`,
      changed: `ドメイン ${format.host(domain)} の DNS レコードを変更：${what}`,
    }[way];
  },
  AutoRenewChanged: ({ domain, on }) => `ドメイン ${format.host(domain)} の自動更新を${on ? "有効化" : "無効化"}`,
  DomainExtraOrdered: ({ domain, extra }) =>
    `ドメイン ${format.host(domain)} に「${vocabulary.domainExtra[extra]}」を注文`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `ドメイン ${format.host(domain)} の「${vocabulary.domainExtra[extra]}」は ${format.day(endsOn)} に終了`,
  DomainsDiffer: ({ domains }) => `レジストラとの差異を検出：${format.number(domains)} 件のドメイン`,
  AffiliateJoined: () => "アフィリエイトプログラムに参加",
  AffiliateCodeChanged: ({ from, to }) => `アフィリエイトコードを ${from} から ${to} に変更`,
  PayoutRequested: ({ account, amount, kind }) =>
    `銀行口座 ${account.ending} への ${format.money(amount)} の支払いを申請（${vocabulary.payoutSource[kind]}）`,
  PayoutWithdrawn: ({ amount }) => `${format.money(amount)} の支払い申請を取り下げ`,
  PayoutDeclined: ({ amount, reason }) => `${format.money(amount)} の支払い申請を却下：${reason}`,
  CommissionPaid: ({ amount }) => `報酬 ${format.money(amount)} を残高に振替`,
  CommissionApproved: ({ amount }) => `報酬 ${format.money(amount)} を承認`,
  CommissionReversed: ({ amount }) => `報酬 ${format.money(amount)} を取消`,
  CommissionSettled: ({ amount, reference }) => `報酬 ${format.money(amount)} の支払いを記録（${reference}）`,
  BillableAdded: ({ billable }) => `請求項目「${billable}」を追加`,
  BillableEdited: ({ billable, cost }) =>
    cost === null
      ? `請求項目「${billable}」を変更`
      : `請求項目「${billable}」を変更：${format.money(cost.before)} → ${format.money(cost.after)}`,
  BillableStopped: ({ billable }) => `請求項目「${billable}」を停止`,
  BillableDeleted: ({ billable }) => `請求項目「${billable}」を削除`,
  QuoteDelivered: ({ quote }) => `見積書 ${quote} を送付`,
  QuoteMade: ({ quote, recipient, until }) =>
    recipient === null
      ? `アカウントの所有者宛ての見積書 ${quote} を作成（${format.day(until)}まで有効）`
      : `見積書 ${quote} を ${recipient} に送信（${format.day(until)}まで有効）`,
  QuoteMessaged: ({ quote }) => `見積書 ${quote} についてメッセージを送信`,
  QuoteChangeRequested: ({ quote }) => `見積書 ${quote} の変更を依頼`,
  QuoteRenewalRequested: ({ quote }) => `見積書 ${quote} を再依頼`,
  QuoteAccepted: ({ quote, invoice: number }) => `見積書 ${quote} を承諾（請求書 ${number}）`,
  QuoteDeclined: ({ quote }) => `見積書 ${quote} を辞退`,
  CampaignMoved: ({ name, status }) => `キャンペーン「${name}」: ${vocabulary.campaignStatus[status]}`,
  QuoteHeld: ({ quote }) => `見積書 ${quote} を保留`,
  QuoteWithdrawn: ({ quote }) => `見積書 ${quote} を取り下げ`,
  ProjectCreated: ({ project }) => `プロジェクト「${project}」を作成`,
  ProjectEdited: ({ changes, project }) =>
    `プロジェクト「${project}」を編集：${Array.join(Array.map(changes, projectChanged), "、")}`,
  ProjectDeleted: ({ project }) => `プロジェクト「${project}」を削除`,
  TaskAdded: ({ project, projectTask: task }) => `プロジェクト「${project}」にタスク「${task}」を追加`,
  TaskEdited: ({ project, projectTask: task }) => `プロジェクト「${project}」のタスク「${task}」を編集`,
  TaskDone: ({ project, projectTask: task }) => `プロジェクト「${project}」のタスク「${task}」を完了に変更`,
  TaskReopened: ({ project, projectTask: task }) => `プロジェクト「${project}」のタスク「${task}」を未完了に変更`,
  TaskRemoved: ({ project, projectTask: task }) => `プロジェクト「${project}」からタスク「${task}」を削除`,
  TasksArranged: ({ project }) => `プロジェクト「${project}」のタスクを並べ替え`,
  TaskListTaken: ({ list, project }) => `プロジェクト「${project}」にタスクリスト「${list}」のタスクを追加`,
  TimerStarted: ({ project }) => `プロジェクト「${project}」でタイマーを開始`,
  TimerStopped: ({ minutes, project }) => `プロジェクト「${project}」のタイマーを ${format.minutes(minutes)} で停止`,
  TimeEntered: ({ minutes, project }) => `プロジェクト「${project}」に ${format.minutes(minutes)} の作業時間を記録`,
  TimeEdited: ({ project }) => `プロジェクト「${project}」の作業時間を編集`,
  TimeRemoved: ({ project }) => `プロジェクト「${project}」の作業時間を削除`,
  TimeBilled: ({ amount, minutes, project }) =>
    `プロジェクト「${project}」の作業時間 ${format.minutes(minutes)} を ${format.money(amount)} で請求`,
  ProjectFileAdded: ({ file, project }) => `プロジェクト「${project}」に ${file} を追加`,
  ProjectFileRemoved: ({ file, project }) => `プロジェクト「${project}」から ${file} を削除`,
  ProjectNoted: ({ project }) => `プロジェクト「${project}」でスタッフ宛てのメッセージを投稿`,
  ProjectMessaged: ({ project }) => `プロジェクト「${project}」で顧客宛てのメッセージを投稿`,
  ProjectAnswered: ({ project }) => `プロジェクト「${project}」にメッセージを投稿`,
  TaskConfirmed: ({ project, projectTask: task }) => `プロジェクト「${project}」のタスク「${task}」を確認`,
  TaskReturned: ({ project, projectTask: task }) => `プロジェクト「${project}」のタスク「${task}」を差し戻し`,
  ProjectTicketLinked: ({ project, ticket }) => `お問い合わせ ${ticket} をプロジェクト「${project}」に関連付け`,
  ProjectTicketUnlinked: ({ project, ticket }) => `お問い合わせ ${ticket} とプロジェクト「${project}」の関連付けを解除`,
  ProjectInvoiceLinked: ({ invoice: number, project }) => `請求書 ${number} をプロジェクト「${project}」に関連付け`,
  ProjectInvoiceUnlinked: ({ invoice: number, project }) =>
    `請求書 ${number} とプロジェクト「${project}」の関連付けを解除`,
  MessageSent: ({ subject, customers }) => `メッセージ「${subject}」を ${format.number(customers)} 件の顧客に送信`,
  TicketOpened: ({ ticket }) => `お問い合わせ ${ticket} を作成`,
  TicketReplied: ({ ticket }) => `お問い合わせ ${ticket} に返信`,
  TicketNoted: ({ ticket }) => `お問い合わせ ${ticket} に内部メモを追加`,
  TicketMailAdmitted: ({ sender, ticket }) => `お問い合わせ ${ticket} に届いた ${sender} からのメールを受け入れ`,
  TicketMailDismissed: ({ sender, ticket }) => `お問い合わせ ${ticket} に届いた ${sender} からのメールを拒否`,
  TicketEdited: ({ ticket, changes }) =>
    `お問い合わせ ${ticket} を編集：${Array.join(Array.map(changes, changed), "、")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `お問い合わせ ${ticket} の${format.list(Array.map(fields, (name) => `「${name}」`))}を変更`,
  TicketFieldPasswordShown: ({ field, ticket }) => `お問い合わせ ${ticket} の「${field}」のパスワードを表示`,
  TicketDeleted: ({ ticket }) => `お問い合わせ ${ticket} を削除`,
  TicketsMerged: ({ ticket, merged }) => `${format.list(merged)} をお問い合わせ ${ticket} に統合`,
  TicketSplit: ({ ticket, into }) => `お問い合わせ ${ticket} のメッセージを新しいお問い合わせ ${into} に分割`,
  TicketRedacted: ({ ticket }) => `お問い合わせ ${ticket} の文字を黒塗り`,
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
  TicketLinkSent: ({ ticket }) => `お問い合わせ ${ticket} の新しいリンクを送信`,
  TicketsClaimed: ({ tickets }) => `アカウント作成前のお問い合わせを引き継ぎ：${format.list(tickets)}`,
  TicketClosed: ({ ticket }) => `お問い合わせ ${ticket} を終了`,
  TicketReopened: ({ ticket }) => `お問い合わせ ${ticket} を再開`,
  AccountCreated: () => "アカウントを作成",
  AccountClosed: () => "アカウントを閉鎖",
  ClosurePlanned: ({ closesOn, erasesOn }) =>
    erasesOn === null
      ? `アカウントの閉鎖日を ${format.day(closesOn)} に設定`
      : `アカウントの閉鎖日を ${format.day(closesOn)}、データの消去日を ${format.day(erasesOn)} に設定`,
  ClosureWithdrawn: () => "アカウントの閉鎖予定を取消し",
  ErasurePlanned: ({ day }) =>
    day === null ? "顧客情報の消去日を解除" : `顧客情報の消去日を ${format.day(day)} に設定`,
  CustomerErased: () => "顧客情報を消去（会計記録は保持）",
  CustomersMerged: ({ from }) => `アカウント ${from} をこのアカウントに統合`,
  CustomersSplit: ({ from }) => `アカウント ${from} との統合を解除`,
  DuplicateIgnored: () => "別のアカウントとは異なる顧客として記録",
  DuplicateRestored: () => "別のアカウントとの重複の可能性を再表示",
  AccountMarked: ({ status }) => ({ active: "顧客を有効に変更", inactive: "顧客を未利用に変更" })[status],
  AccountEntered: () => "このアカウントに切り替え",
  AccountJoined: () => "アカウントへの招待を承諾",
  AccountLeft: () => "アカウントから退出",
  InvitationDeclined: ({ name }) => `招待を辞退：${name}`,
  InvitationWanted: ({ name }) => `新しい招待を希望：${name}`,
  PermissionsRequested: ({ name, permissions }) => `${name} が権限を申請：${allowed(format, permissions)}`,
  PermissionsGranted: ({ name, permissions, until }) =>
    until === null
      ? `${name} に権限を付与：${allowed(format, permissions)}`
      : `${name} に権限を付与（${format.instant(until)} まで）：${allowed(format, permissions)}`,
  PermissionsDeclined: ({ name }) => `${name} の権限の申請を却下`,
  PermissionsEnded: ({ name }) => `${name} の期限付きの権限を終了`,
  AccountOffered: ({ name, until }) => `${name} にアカウントの譲渡を申し出（${format.day(until)}まで）`,
  OfferWithdrawn: ({ name }) => `${name} へのアカウントの譲渡の申し出を取り消し`,
  OfferDeclined: ({ name }) => `アカウントの譲受を辞退：${name}`,
  OwnerChanged: ({ owner }) => `アカウントを ${owner} に譲渡`,
  ProfileChanged: ({ parts }) =>
    parts === undefined
      ? "アカウント情報を変更"
      : `アカウント情報を変更：${format.list(Array.map(parts, (part) => vocabulary.profileField[part]))}`,
  TermChanged: ({ on, term }) =>
    on ? `取引条件を設定：${vocabulary.term[term]}` : `取引条件を解除：${vocabulary.term[term]}`,
  GroupChanged: ({ group }) => (group === null ? "顧客グループから除外" : `顧客グループ「${group}」に追加`),
  FieldPasswordShown: ({ field }) => `「${field}」のパスワードを表示`,
  PayerChanged: ({ payer }) => (payer === null ? "請求書の宛名を顧客に戻す" : `請求書の宛名を ${payer} に変更`),
  MailsChosen: () => "受け取るメールを変更",
  CreditUseChosen: ({ isAutomatic }) => (isAutomatic ? "新しい請求書に残高を使用" : "新しい請求書への残高の使用を停止"),
  ReceivingChosen: () => "請求書の受け取り方法を変更",
  ConsentGiven: ({ choice, words }) => {
    const said = choice === "all" ? "お知らせとご案内を希望" : "お知らせとご案内を四半期に1通希望";
    return words === null ? said : `${said}：「${words}」`;
  },
  ConsentWithdrawn: () => "お知らせとご案内の受け取りを停止",
  EmailChanged: ({ email }) => `メールアドレスを ${email} に変更`,
  EmailChangeRequested: ({ email }) => `メールアドレスを ${email} に変更することを申請`,
  EmailRestored: ({ email }) => `メールアドレスを ${email} に戻す`,
  EmailVerified: () => "メールアドレスを確認",
  TaxIdConfirmed: ({ taxId }) => `税務当局が番号 ${taxId} を有効と確認`,
  TaxIdUnknown: ({ taxId }) => `番号 ${taxId} は税務当局に登録なし`,
  PasswordChanged: () => "パスワードを変更",
  PasswordRemoved: () => "パスワードを削除",
  MailCodesAllowed: () => "メールのコードによるログインをオン",
  MailCodesForbidden: () => "メールのコードによるログインをオフ",
  SignInNoticesChosen: ({ notices }) => `ログインに関するメールを選択：${noticed(format, notices)}`,
  PersonConfirmed: () => "本人確認を再実施",
  PasswordResetRequested: () => "パスワードの再設定を申請",
  TotpEnabled: () => "認証アプリを設定",
  TotpDisabled: () => "認証アプリを解除",
  PasskeyAdded: ({ name }) => `パスキー「${name}」を追加`,
  PasskeyRemoved: ({ name }) => `パスキー「${name}」を削除`,
  RecoveryCodesRenewed: () => "リカバリーコードを再作成",
  RecoveryCodeUsed: () => "リカバリーコードを使用",
  SecondStepsRemoved: () => "2 段階認証を解除",
  LetIn: ({ device: from }) => `別の端末から許可：${device(from)}`,
  LetInRefused: ({ device: from }) => `許可を拒否：${device(from)}`,
  SecondStepsEnding: ({ reason }) => `2 段階認証の解除を受付：${reason}`,
  SecondStepsKept: () => "2 段階認証を維持",
  SignedIn: ({ device: from, ways }) => `ログイン：${device(from)}${signedInWith(format, ways)}`,
  SignInFailed: ({ device: from, guessed }) => `ログインに失敗：${device(from)}（${vocabulary.guessed[guessed]}）`,
  SessionsEnded: ({ name, sessions }) => `${name} を ${format.number(sessions)} か所でログアウト`,
  EntryLinkMade: ({ name }) => `${name} のログインリンクを作成`,
  PhonePinMade: () => "電話用 PIN を作成",
  IdentityConnected: ({ name }) => `${name} のアカウントを連携`,
  IdentityDisconnected: ({ name }) => `${name} のアカウントの連携を解除`,
  ApplicationAllowed: ({ name }) => `アプリケーション ${name} を許可`,
  ApplicationWithdrawn: ({ name }) => `${name} への許可を取り消し`,
  ApplicationSecretRenewed: ({ name }) => `${name} のシークレットを再発行`,
  ApiKeyReplaced: ({ name, until }) => `API キー ${name} を交換、これまでのキーは ${format.day(until)}まで有効`,
  SecretReplaced: ({ name, secret }) => `${name} の「${secret}」を変更`,
  SigningKeyReplaced: () => "アプリケーション向けの署名鍵を交換",
  CalendarShared: () => "カレンダーの iCal アドレスを作成",
  CalendarUnshared: () => "カレンダーの iCal アドレスを無効化",
  ColleagueLeft: ({ name }) => `管理者 ${name} をログイン不可に変更`,
  SiteClosingPlanned: ({ endsAt, startsAt }) =>
    endsAt === null
      ? `ページの閉鎖を ${format.instant(startsAt)} から予定`
      : `ページの閉鎖を予定: ${format.instants({ from: startsAt, until: endsAt })}`,
  SiteClosingDropped: ({ startsAt }) => `${format.instant(startsAt)} に予定していたページの閉鎖を取り消し`,
  SiteOpened: () => "顧客向けページを公開",
  ColleagueLeaving: ({ at, name }) => `管理者 ${name} を ${format.instant(at)} にログイン不可にする予定を設定`,
  ColleagueStays: ({ name }) => `管理者 ${name} をログイン不可にする予定を取り消し`,
  ColleagueReturned: ({ name }) => `管理者 ${name} のログインを再開`,
  AccessRequested: () => "権限の追加を申請",
  AccessDeclined: ({ name }) => `管理者 ${name} の権限の申請を却下`,
  LookedAsRole: ({ name }) => `役割 ${name} として管理画面を表示`,
  PhonePinCompared: ({ isRight }) => (isRight ? "電話用 PIN が一致" : "電話用 PIN が不一致"),
  PhoneCodeSent: () => "お電話用のコードを送信",
  PhoneCodeHeard: () => "お電話用のコードが一致",
  EntryLinksAllowed: ({ on }) => (on ? "ログインリンクを許可" : "ログインリンクの許可を取り消し"),
  SignInServiceSwitched: ({ on, service }) =>
    on ? `${service} でのログインを提供` : `${service} でのログインの提供を停止`,
  MailsSwitched: ({ on }) => (on ? "メールの送信を再開" : "メールの送信を停止"),
  MailReturned: ({ reason, recipient }) => `${recipient} 宛のメールが不達：${reason}`,
  VisitorBlocked: ({ network }) => `${network} からのスタッフのログインを一時的に停止：失敗が多すぎるため`,
  ErrandBegun: ({ as, mayChange, minutes, reason }) => {
    const errand = `${as} としてアカウントを表示（${format.minutes(minutes)}、${mayChange ? "変更可" : "閲覧のみ"}）`;
    return reason === "" ? errand : `${errand}：${reason}`;
  },
  TodoAdded: ({ todo }) => `タスク「${todo}」を追加`,
  TodoEdited: ({ todo }) => `タスク「${todo}」を編集`,
  TodoHanded: ({ from, to, todo }) => {
    if (to === null)
      return from === null ? `タスク「${todo}」の担当を解除` : `タスク「${todo}」を ${from} の担当から解除`;
    return from === null ? `タスク「${todo}」を ${to} に割り当て` : `タスク「${todo}」を ${from} から ${to} に引き継ぎ`;
  },
  TodoDone: ({ todo }) => `タスク「${todo}」を完了に変更`,
  TodoReopened: ({ todo }) => `タスク「${todo}」を未完了に変更`,
  TodoStepDone: ({ step, todo }) => `タスク「${todo}」の手順「${step}」を完了に変更`,
  TodoStepReopened: ({ step, todo }) => `タスク「${todo}」の手順「${step}」を未完了に変更`,
  TodoRemoved: ({ todo }) => `タスク「${todo}」を削除`,
  RecordSaved: ({ record, name }) => `${records[record]}「${name}」を保存`,
  IssueTold: ({ name, status }) => `ネットワーク障害情報「${name}」：${vocabulary.issueStatus[status]}`,
  FollowingChanged: () => "ネットワークの通知設定を変更",
  NameWatched: ({ domain }) => `ドメイン ${format.host(domain)} の空き通知を設定`,
  NameUnwatched: ({ domain }) => `ドメイン ${format.host(domain)} の空き通知を解除`,
  WatchedNameFree: ({ domain }) => `通知設定中のドメイン ${format.host(domain)} が登録可能に`,
  StockAwaited: ({ name, quantity }) => `入荷通知に登録：${format.number(quantity)} × ${name}`,
  StockForgone: ({ name }) => `入荷通知の登録を取り消し：${name}`,
  StockKept: ({ name, quantity, until }) =>
    `入荷通知の登録者に ${format.instant(until)} まで取り置き：${format.number(quantity)} × ${name}`,
  StockReleased: ({ name, quantity }) => `入荷通知の登録者への取り置きが終了：${format.number(quantity)} × ${name}`,
  IssueFollowed: ({ name }) => `ネットワーク障害情報「${name}」を購読`,
  IssueUnfollowed: ({ name }) => `ネットワーク障害情報「${name}」の購読を解除`,
  FollowerAdded: () => "ゲストによるネットワーク状況の購読",
  FollowerRemoved: () => "ゲストによるネットワーク状況の購読解除",
  ServerSilent: ({ checks, name }) => `サーバー「${name}」が応答なし：${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `サーバー「${name}」が応答を再開：${asked(format, checks)}`,
  ServerEntered: ({ name }) => `サーバー「${name}」のコントロールパネルにログイン`,
  CertificateTrusted: ({ fingerprint, name }) => `サーバー「${name}」の証明書 ${fingerprint} を信頼済みに設定`,
  RecordDeleted: ({ record, name }) => `${records[record]}「${name}」を削除`,
  TextReworded: ({ language, text }) => `ページの文言を変更（${endonyms[language]}）：${text}`,
  ArticleSaved: ({ name }) => `ヘルプ記事「${name}」を保存`,
  ArticleWritten: ({ language, name }) => `ヘルプ記事「${name}」を執筆（${endonyms[language]}）`,
  ArticlePublished: ({ languages, name }) =>
    `ヘルプ記事「${name}」を公開（${format.list(Array.map(languages, (language) => endonyms[language]))}）`,
  TranslationRemoved: ({ language, name }) => `ヘルプ記事「${name}」の翻訳を削除（${endonyms[language]}）`,
  RecordsArranged: ({ record }) => `並び順を変更：${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) => `${prefix} で始まるプロモーションコードを ${format.number(count)} 件作成`,
  ProductTried: ({ name, server }) => `${server} で「${name}」の開設をテスト`,
  CostsChanged: ({ registrar, extensions }) => `${registrar} で ${format.number(extensions)} 件の拡張子の原価が変更`,
  PricesAdopted: ({ extensions }) => `${format.number(extensions)} 件の拡張子の料金を原価から計算`,
  ExtensionsChanged: ({ extensions }) => `${format.number(extensions)} 件のドメイン拡張子を一括変更`,
  UnionRulesAdded: ({ rules }) => `EU 向けの税率ルールを ${format.number(rules)} 件追加`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `欧州中央銀行の ${format.day(day)} の為替レートを取り込み、価格を調整`
      : `欧州中央銀行の ${format.day(day)} の為替レートを取り込み`,
  TaxRateChanged: ({ before, country, rate }) =>
    `${format.country(country)}の税率を ${format.rate(before)} から ${format.rate(rate)} に変更`,
  JobFailed: ({ task, subject }) => `処理の失敗：${vocabulary.task[task]}${subject === "" ? "" : `（${subject}）`}`,
  JobRetried: ({ task, subject }) => `失敗した処理を再実行：${vocabulary.task[task]}（${subject}）`,
  WorkAssigned: ({ from, kind, subject, to }) => {
    const work = `${vocabulary.queueKind[kind]}（${subject}）`;
    if (to === null) return from === null ? `作業の担当を解除：${work}` : `作業を ${from} の担当から解除：${work}`;
    return from === null ? `作業を ${to} に割り当て：${work}` : `作業を ${from} から ${to} に引き継ぎ：${work}`;
  },
  WorkScheduled: ({ dueOn, kind, subject }) =>
    dueOn === null
      ? `作業の期日を解除：${vocabulary.queueKind[kind]}（${subject}）`
      : `作業の期日を ${format.day(dueOn)} に設定：${vocabulary.queueKind[kind]}（${subject}）`,
  JobDismissed: ({ task, subject }) => `失敗した処理を破棄：${vocabulary.task[task]}（${subject}）`,
  TaskPostponed: ({ name, note, task, until }) => {
    const what = `${vocabulary.scheduledTask[task]}、${name}${note === "" ? "" : `：${note}`}`;
    return until === null ? `1 回省略：${what}` : `${format.day(until)} まで延期：${what}`;
  },
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null ? "日次処理を手動で開始" : `日次処理の一部を手動で開始：${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `通知 ${hook} でテストを送信`,
  ReportsSent: ({ reports }) => `レポートを送信：${reports}`,
  BooksHandedOver: ({ entries, month }) => `${format.month(month)} の帳簿を提出：仕訳 ${format.number(entries)} 件`,
  BooksTakenBack: ({ month }) => `${format.month(month)} の帳簿の提出を取り消し`,
  DailyWorkDone: ({ failures, tasks }) => {
    if (tasks === null)
      return failures === 0 ? "日次処理を完了" : `日次処理を完了（${format.number(failures)} 件失敗）`;
    return failures === 0
      ? `日次処理の一部を完了：${dailyTasks(format, tasks)}`
      : `日次処理の一部を完了（${format.number(failures)} 件失敗）：${dailyTasks(format, tasks)}`;
  },
  HostedLooksOrdered: ({ services }) => `${format.number(services)} 件のホスティングサービスのドメインを再確認`,
  FileHomeChanged: ({ fileKind, store }) =>
    `ファイルの保存先を変更：${vocabulary.fileKind[fileKind]} → ${store ?? "このサーバー"}`,
  FilesMoved: ({ fileKind, files }) => `${format.number(files)} 件のファイルを移動：${vocabulary.fileKind[fileKind]}`,
  BackupsPlanned: ({ keepDays, where }) =>
    where === null
      ? "毎日のバックアップを無効化"
      : `毎日のバックアップの保存先：${where}（保管期間 ${format.number(keepDays)} 日）`,
  BackupKeyMade: () => "バックアップサーバー用の新しい鍵を作成",
  BackupMade: ({ name, size }) => `バックアップ ${name} を作成（${format.fileSize(size)}）`,
  BackupTaken: ({ name }) => `バックアップ ${name} をダウンロード`,
  ImportDone: ({ added, source }) => `${source} から ${format.number(added)} 件のデータを引き継ぎ`,
  VersionChanged: ({ backup, from, to }) =>
    from === null
      ? `wsctl ${to} のプラグインを更新（直前のバックアップ：${backup}）`
      : `wsctl を ${from} から ${to} に更新（直前のバックアップ：${backup}）`,
  NoteAdded: ({ sticky }) => (sticky ? "ピン留めしたメモを追加" : "メモを追加"),
  NoteEdited: ({ sticky }) => (sticky ? "ピン留めしたメモを変更" : "メモを変更"),
  NoteRemoved: () => "メモを削除",
  AccountFileAdded: ({ shared, title }) => (shared ? `ファイル「${title}」を顧客と共有` : `ファイル「${title}」を追加`),
  AccountFileChanged: ({ shared, title }) =>
    shared ? `顧客に表示されるファイル「${title}」を変更` : `スタッフだけに表示されるファイル「${title}」を変更`,
  AccountFileRemoved: ({ title }) => `ファイル「${title}」を削除`,
  TicketFeeProposed: ({ amount, description, ticket }) =>
    `お問い合わせ ${ticket} で「${description}」（${format.money(amount)}）を提案`,
  TicketFeeAccepted: ({ amount, description, ticket }) =>
    `お問い合わせ ${ticket} の「${description}」（${format.money(amount)}）を承諾`,
  TicketFeeDeclined: ({ amount, description, ticket }) =>
    `お問い合わせ ${ticket} の「${description}」（${format.money(amount)}）を辞退`,
  TicketFeeWithdrawn: ({ amount, description, ticket }) =>
    `お問い合わせ ${ticket} の「${description}」（${format.money(amount)}）を取り下げ`,
  ProjectAgreed: ({ amount, project }) => `プロジェクト「${project}」に ${format.money(amount)} で合意`,
  ProjectPriceBilled: ({ amount, project }) => `プロジェクト「${project}」を ${format.money(amount)} で請求`,
  TicketBilled: ({ amount, description, ticket }) =>
    `お問い合わせ ${ticket} で「${description}」を ${format.money(amount)} で請求`,
});

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "1 番目のネームサーバーのプレフィックス",
  secondPrefix: "2 番目のネームサーバーのプレフィックス",
  prefixHint: "ns1 → ns1.example.com",
};

export const installation: Messages["installation"] = {
  full: "フルアクセス",
  support: "サポート",
  billing: "お支払い",
  onHold: "保留",
  inProgress: "対応中",
  notSetUp: "wsctl は未設定です。設定用のリンクはサーバーの出力にあります",
};

export const event: Messages["event"] = {
  customer: "顧客",
  subject: "件名",
  department: "部署",
  assignee: "担当者",
  product: "商品",
  domain: "ドメイン",
  total: "合計",
  status: "状態",
  open: "wsctl で開く",
};

export const objection: Messages["objection"] = {
  fact: (name, value) => `${name}：${value}`,
  subject: (number) => `請求書 ${number} の訂正`,
  kind: "種類",
  expected: "正しい金額",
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
  note: "コントロールパネルなし、サーバーは変更されていません",
};
