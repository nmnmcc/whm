import type { Count } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

export const domains: CustomerTexts["domains"] = {
  list: {
    domain: "ドメイン",
    status: "状態",
    expires: "登録期限",
    renewal: "更新",
    automatic: "自動",
    ends: "更新しない",
    price: "料金",
    find: "ドメインを探す",
    empty: "ドメインはまだありません。",
  },
  years: (n: Count) => `${n.text} 年`,
  domain: {
    pending: "このドメインはまだ登録されていません。ご注文のお支払いと確認が済み次第、登録します。",
    pendingRegistration: "レジストリで登録手続き中です。数日かかることがあります。",
    pendingTransfer: "当社への移管手続き中です。数日かかることがあります。",
    grace: "このドメインは期限切れですが、まだ更新できます。継続するには、お早めに更新してください。",
    redemption:
      "このドメインは期限切れで、まもなくレジストリが削除します。更新料金とは別に手数料をお支払いいただければ、まだ取り戻せます。",
    expired: "このドメインは期限切れです。取り戻したい場合はお問い合わせください。",
    toOrder: "ご注文を見る",
    toInvoices: "未払いの請求書を見る",
    since: "ご利用開始日",
    order: "ご注文",
  },
  renewal: {
    title: "更新",
    isOn: (day: string, years: string, amount: string) =>
      `ドメインは自動で更新されます。${years}分の料金 ${amount} のお支払い日は${day}です。`,
    premium:
      "このドメインには、レジストリが通常より高い料金を設定しています。更新は 1 年ごとで、専用の料金が適用されます。",
    isOff: "ドメインは更新されません。期限が過ぎると、ほかの人が登録できるようになります。",
    turnOn: "自動で更新する",
    turnOff: "更新しない",
    question: (name: string) => `${name} を更新しないようにしますか？`,
    consequence: "期限が過ぎると、この名前のウェブサイトとメールは使えなくなり、ほかの人が登録できるようになります。",
  },
  renewals: {
    now: "今すぐ更新",
    hint: "ドメインの料金を、本日の価格で、お好きな年数分まとめて前払いできます。追加オプションも一緒に更新されます。",
    term: "期間",
    none: "更新できるドメインはありません。",
    until: (day) => `${day}まで更新`,
    from: (day) => `${day} から更新できます`,
    withFee: (fee) => `ドメインが期限切れのため、この料金には手数料 ${fee} が含まれています。`,
    more: "期限の近いドメインから順に表示しています。ほかのドメインは名前で検索してください。",
  },
  extras: {
    title: "追加オプション",
    extra: "追加オプション",
    available: "このドメインで利用可能",
    yearly: "年額",
    dueNow: "今回のお支払い",
    endsOn: (day) => `${day} に終了`,
    question: (name) => `「${name}」を追加しますか？`,
    consequence: (amount) => `${amount} の請求書が発行されます。お支払い後に有効になります。`,
    free: "すぐに有効になります。今回のお支払いはありません。",
    end: "解約",
    endQuestion: (name) => `「${name}」を解約しますか？`,
    endConsequence: {
      idProtection: "お名前とご住所が公開の登録情報に表示されるようになります。",
      records: "レコードは現在のまま残りますが、変更できなくなります。",
      forwards: "このドメインのアドレス宛てのメールは転送されなくなります。",
    },
  },
  nameservers: {
    title: "ネームサーバー",
    names: "ホスト名（1 行に 1 つ）",
    hint: "2 つ以上入力してください。変更が行き渡るまで 1 日ほどかかることがあります。",
  },
  moving: {
    title: "ほかの事業者への移管",
    locked: "ドメインは第三者に移管されないようロックされています。移管する前にロックを解除してください。",
    unlocked: "ドメインはロックされていません。認証コードを知っている人は移管できます。",
    lock: "ロックする",
    unlock: "ロックを解除する",
    unlockQuestion: (name: string) => `${name} のロックを解除しますか？`,
    unlockConsequence:
      "解除すると、認証コードを知っている人が移管できるようになります。移管しない場合は再度ロックしてください。",
    code: "認証コード",
    codeHint: "移管先の事業者から求められます。ほかの人には教えないでください。",
    showCode: "認証コードを表示する",
    mailed: (email: string) => `認証コードは、レジストラから ${email} に送信されます。`,
  },
  registrant: {
    title: "登録者",
    hint: "ドメインはこの情報で登録されています。変更するにはお問い合わせください。",
  },
  registry: {
    unknown: "レジストラから応答がありません。当社の記録を表示しています。",
  },
};
