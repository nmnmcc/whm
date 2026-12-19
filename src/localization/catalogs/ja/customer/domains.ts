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
    pendingTransfer: "当社への移管手続き中です。数日かかることがあります。",
    grace: "このドメインは期限切れですが、まだ更新できます。継続するには、お早めに請求書をお支払いください。",
    expired: "このドメインは期限切れです。取り戻したい場合はお問い合わせください。",
    toOrder: "ご注文を見る",
    toInvoices: "未払いの請求書を見る",
    since: "ご利用開始日",
    order: "ご注文",
    idProtection: "登録者情報の非公開",
    idProtected: "お客様の情報は公開されません。",
  },
  renewal: {
    title: "更新",
    isOn: (day: string, years: string, amount: string) =>
      `ドメインは自動で更新されます。${years}分の料金 ${amount} のお支払い日は${day}です。`,
    isOff: "ドメインは更新されません。期限が過ぎると、ほかの人が登録できるようになります。",
    turnOn: "自動で更新する",
    turnOff: "更新しない",
    question: (name: string) => `${name} を更新しないようにしますか？`,
    consequence: "期限が過ぎると、この名前のウェブサイトとメールは使えなくなり、ほかの人が登録できるようになります。",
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
