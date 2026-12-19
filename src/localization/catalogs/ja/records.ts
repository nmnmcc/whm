import type { RecordKind } from "#domain/Activity";

import type { Messages } from "../../Messages.ts";

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `${company} – 請求書 ${number}`,
  named: (name, domain) => `${name}（${domain}）`,
  during: (what, period) => `${what}　${period}`,
  option: (name, choice) => `${name}：${choice}`,
  setupFee: (name) => `${name}　初期費用`,
  promotion: (code, name) => `プロモーション ${code}　${name}`,
  registration: (domain, n) => `ドメイン登録 ${domain}（${n.text}年）`,
  transfer: (domain, n) => `ドメイン移管 ${domain}（${n.text}年延長）`,
  renewal: (domain, n) => `ドメイン更新 ${domain}（${n.text}年）`,
  change: (from, to) => `${from} から ${to} への変更`,
  changedOptions: (name) => `${name} のオプション変更`,
  quote: (number, subject) => `見積書 ${number}：${subject}`,
  lateFee: "支払遅延手数料",
  funds: "アカウント残高のチャージ",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "お支払い期限を過ぎているため",
  Staff: ({ note }) => note,
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `請求書 ${number} の支払いに充当`,
  Overpaid: ({ invoice: number }) => `請求書 ${number} の過払い分`,
  FundsAdded: ({ invoice: number }) => `請求書 ${number} によるチャージ`,
  InvoiceCancelled: ({ invoice: number }) => `請求書 ${number} の取消による返還`,
  InvoiceReduced: ({ invoice: number }) => `請求書 ${number} の減額による返還`,
  PaymentCredited: ({ payment }) => `支払い ${payment} の残高への返金`,
  RefundTaken: ({ refund }) => `返金 ${refund} に伴う差引き`,
  WrittenOff: ({ refund }) => `償却：返金 ${refund} に使用済みの残高が含まれていたため`,
  Downgraded: ({ service }) => `${service} の未使用期間分`,
  Commission: () => "アフィリエイト報酬",
  Adjusted: ({ note }) => note,
});

const records: Readonly<Record<RecordKind, string>> = {
  addon: "追加オプション",
  admin: "管理者",
  announcement: "お知らせ",
  apiKey: "API キー",
  article: "記事",
  cannedReply: "定型返信",
  category: "カテゴリー",
  contact: "連絡先",
  currency: "通貨",
  customer: "顧客",
  customerGroup: "顧客グループ",
  department: "部署",
  gateway: "決済手段",
  networkIssue: "ネットワーク障害情報",
  optionGroup: "オプショングループ",
  product: "商品",
  productGroup: "商品グループ",
  promotion: "プロモーション",
  quote: "見積書",
  registrar: "レジストラ",
  role: "役割",
  server: "サーバー",
  settings: "設定",
  taxRule: "税規則",
  template: "メールテンプレート",
  ticket: "チケット",
  tld: "ドメイン拡張子",
};

export const activity: Messages["activity"] = (format) => ({
  InvoiceCreated: ({ invoice: number, total }) => `請求書 ${number}（${format.money(total)}）を作成`,
  InvoiceIssued: ({ invoice: number }) => `請求書 ${number} を発行`,
  InvoiceEdited: ({ invoice: number }) => `請求書 ${number} を編集`,
  InvoiceReduced: ({ invoice: number }) => `請求書 ${number} から明細を削除`,
  InvoiceCancelled: ({ invoice: number }) => `請求書 ${number} を取消`,
  InvoicePaid: ({ invoice: number }) => `請求書 ${number} の支払いが完了`,
  LateFeeAdded: ({ invoice: number, fee }) => `請求書 ${number} に遅延手数料 ${format.money(fee)} を追加`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `請求書 ${number} に対する ${format.money(amount)} を ${gateway} で受領（${reference}）`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `請求書 ${number} の支払い ${reference} のうち ${format.money(amount)} を返金`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `請求書 ${number} の支払い ${reference} のうち ${format.money(amount)} を残高に振替`,
  ChargeFailed: ({ invoice: number, gateway, reason }) =>
    `${gateway} による請求書 ${number} の自動決済に失敗：${reason}`,
  CreditAdjusted: ({ amount, note }) => `残高を ${format.money(amount)} 調整：${note}`,
  PayMethodKept: ({ label }) => `支払方法 ${label} を保存`,
  PayMethodRemoved: ({ label }) => `支払方法 ${label} を削除`,
  OrderPlaced: ({ order }) => `注文 ${order} を受付`,
  OrderAccepted: ({ order }) => `注文 ${order} を承認`,
  OrderCancelled: ({ order }) => `注文 ${order} を取消`,
  OrderMarkedFraud: ({ order }) => `注文 ${order} を不正注文として処理`,
  ServiceEdited: ({ service }) => `サービス ${service} を編集`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `サービス ${service} を開設`,
      suspend: `サービス ${service} を停止`,
      unsuspend: `サービス ${service} の停止を解除`,
      terminate: `サービス ${service} を削除`,
      change: `コントロールパネルでサービス ${service} のプランを変更`,
      password: `サービス ${service} のパスワードを変更`,
      login: `サービス ${service} のコントロールパネルにログイン`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `サービス ${service} の即時解約を申請`,
      end_of_period: `サービス ${service} の期間満了時の解約を申請`,
    })[kind],
  CancellationDismissed: ({ service }) => `サービス ${service} の解約申請を取下げ`,
  UpgradeApplied: ({ service }) => `サービス ${service} のプランを変更`,
  AddonOrdered: ({ service, addon }) => `サービス ${service} に追加オプション ${addon} を注文`,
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
  QuoteDelivered: ({ quote }) => `見積書 ${quote} を送付`,
  QuoteAccepted: ({ quote, invoice: number }) => `見積書 ${quote} を承諾（請求書 ${number}）`,
  TicketOpened: ({ ticket }) => `チケット ${ticket} を作成`,
  AccountCreated: () => "アカウントを作成",
  AccountClosed: () => "アカウントを閉鎖",
  ProfileChanged: () => "アカウント情報を変更",
  EmailChanged: ({ email }) => `メールアドレスを ${email} に変更`,
  EmailVerified: () => "メールアドレスを確認",
  PasswordChanged: () => "パスワードを変更",
  PasswordResetRequested: () => "パスワードの再設定を申請",
  TotpEnabled: () => "2 段階認証を有効化",
  TotpDisabled: () => "2 段階認証を無効化",
  SignedIn: () => "ログイン",
  ActingBegun: () => "顧客の代理操作を開始",
  RecordSaved: ({ record, name }) => `${records[record]}「${name}」を保存`,
  RecordDeleted: ({ record, name }) => `${records[record]}「${name}」を削除`,
  DailyWorkDone: ({ failures }) =>
    failures === 0 ? "日次処理を完了" : `日次処理を完了（${format.number(failures)} 件失敗）`,
});
