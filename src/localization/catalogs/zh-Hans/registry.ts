import type { RegistryWords } from "../en/registry.ts";

export const registry: RegistryWords = {
  person: {
    givenName: "名",
    givenNameHint: "如果只有一个名字，请填写在这里。",
    familyName: "姓",
    organization: "组织",
    email: "电子邮箱",
    phone: "电话",
    phoneHint: "请以 + 和国家/地区代码开头。",
  },
  part: {
    contacts: "修改联系信息",
    hosts: "自有域名服务器",
  },
  back: (domain) => `返回 ${domain}`,
  title: {
    contacts: (domain) => `${domain} 的联系信息`,
    hosts: (domain) => `${domain} 下的域名服务器`,
  },
  contacts: {
    hint: "这些是注册局登记的信息。如果注册人的姓名、组织或电子邮箱发生变化，注册局可能要求原注册人和新注册人确认，并在 60 天内禁止转移该域名。",
    role: {
      registrant: "注册人",
      admin: "管理联系人",
      tech: "技术联系人",
      billing: "付款联系人",
    },
    other: {
      admin: "由其他人负责管理",
      tech: "由其他人负责技术",
      billing: "由其他人负责付款",
    },
    saved: "联系信息已修改。",
  },
  verification: {
    waiting: (email) =>
      `电子邮箱 ${email} 尚未验证。注册商已向该邮箱发送一封带有链接的邮件。如果 15 天内没有打开该链接，域名将停止使用。`,
    changing: "注册人变更正在等待原注册人或新注册人确认，双方都已收到相关邮件。",
    resend: "重新发送邮件",
    sent: "邮件已发送。",
  },
  hosts: {
    hint: (example) =>
      `以域名本身命名的域名服务器，例如 ${example}。只有在注册局登记了它们的地址，其他人才能找到它们。`,
    none: "目前还没有。",
    name: "名称",
    addresses: "地址",
    add: "登记域名服务器",
    label: (domain) => `.${domain} 前面的名称`,
    labelHint: "如果已经登记，其地址将被替换。",
    addressLines: "IP 地址，每行一个",
    addressHint: "IPv4 或 IPv6 地址，例如 203.0.113.10 和 2001:db8::10。",
    saved: "域名服务器已在注册局登记。",
    question: (host) => `要删除 ${host} 吗？`,
    consequence: "使用它的域名将无法访问。",
    removal: "删除域名服务器",
    noList: "注册商没有提供列表，请输入要删除的域名服务器的名称。",
    removed: "域名服务器已删除。",
  },
  release: {
    title: "转到其他服务商",
    hint: "英国的域名通过新服务商的标签移交。移交后，该域名会立即离开我们，我们无法再对其做任何更改。",
    tag: "新服务商的标签",
    tagHint: "请向新服务商索取，也称为 IPS 标签。",
    send: (domain) => `移交 ${domain}`,
  },
  removal: {
    title: "删除域名",
    hint: "不再需要的域名只要不续费，到期后就会失效。只有希望它提前消失时才需要删除。",
    remove: "删除域名",
    question: (domain) => `要彻底删除 ${domain} 吗？`,
    consequence: "使用该名称的网站和邮件会立即停止工作，其他人可以注册该域名。已支付的费用不予退还。",
  },
};
