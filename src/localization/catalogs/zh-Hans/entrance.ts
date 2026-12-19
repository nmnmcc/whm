import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "登录",
    email: "电子邮件地址",
    password: "密码",
    code: "身份验证器中的验证码",
    codeHint: "每 30 秒更新一次的六位数字。",
    forgotten: "忘记密码？",
    register: "创建账户",
  },
  forgotten: {
    title: "忘记密码",
    intro: "请输入您的电子邮件地址，我们会发送链接供您设置新密码。",
    send: "发送链接",
    sent: "如果存在使用此地址的账户，链接已发送，有效期为一小时。",
  },
  choose: {
    title: "设置密码",
    password: "新密码",
    hint: (least: string) => `至少 ${least} 个字符。几个只有您才会组合在一起的词语，容易记住又难以猜到。`,
    save: "设置密码",
    done: "新密码已设置，您现在可以使用它登录。",
  },
  security: {
    title: "登录与安全",
    password: {
      title: "密码",
      current: "当前密码",
      next: "新密码",
      save: "更改密码",
      done: "密码已更改，其他所有设备均已退出登录。",
    },
    totp: {
      title: "两步验证",
      isOn: "每次登录时都需要输入身份验证器中的验证码。",
      isOff: "使用身份验证器后，任何人都无法仅凭您的密码登录。",
      start: "设置身份验证器",
      scan: "请使用手机上的身份验证器扫描此码，或输入下方的密钥。",
      picture: "供身份验证器扫描的二维码",
      key: "密钥",
      confirm: "请输入其显示的验证码和您的密码以确认。",
      turnOn: "启用",
      turnOff: "停用",
      turnOffHint: "请输入密码以停用。",
    },
  },
};
