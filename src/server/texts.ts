/** What whm writes into the records of a customer, in the customer's language. */
import { formatPeriod, type Period } from "#domain/Cycle";
import type { Language } from "#domain/Text";

const en = {
  creditApplied: (invoice: string) => `Credit applied to invoice ${invoice}`,
  overpaid: (invoice: string) => `Overpayment of invoice ${invoice}`,
  fundsAdded: (invoice: string) => `Funds added by invoice ${invoice}`,
  returnedFromCancelled: (invoice: string) => `Returned from cancelled invoice ${invoice}`,
  returnedFromReduced: (invoice: string) => `Returned from reduced invoice ${invoice}`,
  refundedToCredit: (payment: string) => `Refund of payment ${payment} to credit`,
  takenBack: (refund: string) => `Taken back for refund ${refund}`,
  writtenOff: (refund: string) => `Written off: refund ${refund} of credit already spent`,
  refundOf: (payment: string) => `Refund of payment ${payment}`,
  downgraded: (name: string) => `Unused time of ${name}`,
  commission: "Affiliate commission",
  lateFee: "Late payment fee",
  addFunds: "Add funds to account",
  service: (name: string, domain: string | null) => (domain === null ? name : `${name} – ${domain}`),
  during: (what: string, period: Period) => `${what} (${formatPeriod(period)})`,
  setupFee: (name: string) => `${name} – setup fee`,
  promotion: (code: string, name: string) => `Promotion ${code} – ${name}`,
  groupDiscount: (name: string) => `Customer discount – ${name}`,
  domain: {
    register: (name: string, years: number) =>
      `Domain registration ${name}, ${years} ${years === 1 ? "year" : "years"}`,
    transfer: (name: string, years: number) => `Domain transfer ${name}, ${years} ${years === 1 ? "year" : "years"}`,
    renew: (name: string, years: number) => `Domain renewal ${name}, ${years} ${years === 1 ? "year" : "years"}`,
  },
  upgrade: (from: string, to: string) => (from === to ? `Change of ${from}` : `Change from ${from} to ${to}`),
  quote: (number: string) => `Quote ${number}`,
};

const chinese: typeof en = {
  creditApplied: (invoice) => `余额支付账单 ${invoice}`,
  overpaid: (invoice) => `账单 ${invoice} 多付款项`,
  fundsAdded: (invoice) => `账单 ${invoice} 充值`,
  returnedFromCancelled: (invoice) => `已取消账单 ${invoice} 退回`,
  returnedFromReduced: (invoice) => `账单 ${invoice} 减额退回`,
  refundedToCredit: (payment) => `付款 ${payment} 退至余额`,
  takenBack: (refund) => `退款 ${refund} 扣回`,
  writtenOff: (refund) => `核销：退款 ${refund} 对应的余额已使用`,
  refundOf: (payment) => `付款 ${payment} 的退款`,
  downgraded: (name) => `${name} 未使用的时长`,
  commission: "推广佣金",
  lateFee: "逾期付款费用",
  addFunds: "账户充值",
  service: (name, domain) => (domain === null ? name : `${name} – ${domain}`),
  during: (what, period) => `${what}（${formatPeriod(period)}）`,
  setupFee: (name) => `${name} – 开通费`,
  promotion: (code, name) => `优惠码 ${code} – ${name}`,
  groupDiscount: (name) => `客户折扣 – ${name}`,
  domain: {
    register: (name, years) => `注册域名 ${name}，${years} 年`,
    transfer: (name, years) => `转入域名 ${name}，${years} 年`,
    renew: (name, years) => `续费域名 ${name}，${years} 年`,
  },
  upgrade: (from, to) => (from === to ? `变更 ${from}` : `由 ${from} 变更为 ${to}`),
  quote: (number) => `报价单 ${number}`,
};

export const texts: Record<Language, typeof en> = { en, "zh-CN": chinese };
