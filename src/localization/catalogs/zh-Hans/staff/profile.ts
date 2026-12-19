import type { StaffTexts } from "../../en/staff/index.ts";

export const profile: StaffTexts["profile"] = {
  own: {
    name: "姓名",
    nameHint: "客户会在您回复的工单旁看到它。",
    language: "语言",
    languageHint: "用于这些页面和您收到的邮件。",
    timeZone: "时区",
    timeZoneNone: "使用浏览器的时区",
  },
  keys: {
    intro: "使用密钥，您的程序可以通过 API 执行您在这里能做的一切操作。",
    manual: "API 说明（OpenAPI）",
    add: "新建密钥",
    description: "用途",
    descriptionHint: "方便您日后区分各个密钥。",
    networks: "允许使用的来源",
    networksHint: "每行一个地址或网段，例如 203.0.113.7 或 2001:db8::/32。留空则可从任何地方使用。",
    create: "创建密钥",
    fresh: "您的新密钥",
    freshHint: "请立即复制并妥善保管，之后不会再显示。",
    header: "程序在每次请求中通过此请求头发送：",
    kept: "我已复制",
    anywhere: "任何地方",
    createdAt: "创建时间",
    lastUsedAt: "上次使用",
    never: "从未",
    question: (name: string) => `要删除密钥“${name}”吗？`,
    consequence: "使用它的程序将立即无法再执行任何操作。",
  },
};
