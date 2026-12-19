import type { Count } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

export const domains: CustomerTexts["domains"] = {
  list: {
    domain: "網域",
    status: "狀態",
    expires: "註冊至",
    renewal: "續費",
    automatic: "自動",
    ends: "不續費",
    price: "價格",
    find: "尋找網域",
    empty: "您還沒有網域。",
  },
  years: (n: Count) => `${n.text} 年`,
  domain: {
    pending: "此網域尚未註冊。訂單付款並審核後，我們會立即辦理。",
    pendingTransfer: "正在轉入我們這裡，可能需要幾天。",
    grace: "此網域已過期，但仍可續費。請儘快支付帳單以保留它。",
    expired: "此網域已過期。如需取回，請與我們聯絡。",
    toOrder: "檢視訂單",
    toInvoices: "檢視未付帳單",
    since: "開始日期",
    order: "訂單",
    idProtection: "註冊資訊保護",
    idProtected: "您的資訊不會公開。",
  },
  renewal: {
    title: "續費",
    isOn: (day: string, years: string, amount: string) =>
      `網域會自動續費：${years}的費用為 ${amount}，應於 ${day}支付。`,
    isOff: "網域不會續費。到期後，其他人可以註冊它。",
    turnOn: "自動續費",
    turnOff: "不再續費",
    question: (name: string) => `要讓 ${name} 到期嗎？`,
    consequence: "到期後，使用此名稱的網站和信箱將停止運作，其他人也可以註冊它。",
  },
  nameservers: {
    title: "名稱伺服器",
    names: "主機名稱，每行一個",
    hint: "至少兩個。變更可能需要一天才能全面生效。",
  },
  moving: {
    title: "轉移到其他服務商",
    locked: "網域已鎖定，他人無法轉走。轉移前請先解鎖。",
    unlocked: "網域未鎖定。持有轉移碼的人可以將其轉走。",
    lock: "鎖定",
    unlock: "解鎖",
    unlockQuestion: (name: string) => `要解鎖 ${name} 嗎？`,
    unlockConsequence: "解鎖後，持有轉移碼的人可以轉走網域。若不轉移，請重新鎖定。",
    code: "轉移碼",
    codeHint: "新服務商會要求提供。請勿告訴其他人。",
    showCode: "顯示轉移碼",
    mailed: (email: string) => `註冊商會將轉移碼寄至 ${email}。`,
  },
  registrant: {
    title: "註冊人",
    hint: "網域以這些資訊註冊。如需變更，請與我們聯絡。",
  },
  registry: {
    unknown: "註冊商暫時沒有回應，此處顯示的是我們的記錄。",
  },
};
