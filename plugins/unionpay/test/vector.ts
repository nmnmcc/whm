/**
 * What UnionPay's test environment answered on 2026-12-21 to a query of an
 * order that does not exist, signed with a key that it does not know for the
 * merchant. Its signing certificate, which it sends along, ends its lines in CR LF.
 */

import { Array } from "effect";

const certificate = Array.join(
  [
    "-----BEGIN CERTIFICATE-----",
    "MIIEZDCCA0ygAwIBAgIFEGFQd0IwDQYJKoZIhvcNAQEFBQAwWDELMAkGA1UEBhMC",
    "Q04xMDAuBgNVBAoTJ0NoaW5hIEZpbmFuY2lhbCBDZXJ0aWZpY2F0aW9uIEF1dGhv",
    "cml0eTEXMBUGA1UEAxMOQ0ZDQSBURVNUIE9DQTEwHhcNMjUwNTE2MDc0NTA4WhcN",
    "MzAwNTE2MDc0NTA4WjCBljELMAkGA1UEBhMCY24xEjAQBgNVBAoTCUNGQ0EgT0NB",
    "MTEWMBQGA1UECxMNTG9jYWwgUkEgT0NBMTEUMBIGA1UECxMLRW50ZXJwcmlzZXMx",
    "RTBDBgNVBAMMPDA0MUA4MzEwMDAwMDAwMDgzMDQwQOS4reWbvemTtuiBlOiCoeS7",
    "veaciemZkOWFrOWPuEAwMDAxNjQ5NTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCC",
    "AQoCggEBAOWcIJqNk3eX4A/NmsInAnTS7s+SPFwJhKDLCYc2o3QURArwomEw92te",
    "D9vyUd397F5U6B/JDOxPKMdMexyhF66KmAqdKalPARlMZgP2HoEuI1kC8rYWTOfW",
    "gY1oELSOH+ND9J0QqQBBp7RD8mh0QiS0qauRBX+/0PYEbj6U6dQrpwz4ZC635cqu",
    "WqqPgG7crEdSQJmfKI6dMDs3XsmpNxXMP9A63cds+W8SxAJEJzpJKuwoNheMwMEt",
    "lCS8nO7eLwdeWTrQ9zc/LasJLCWNyh2OB4gmmFMKP6eLl1vmiNLqdEpsJQaA16Cx",
    "BCUqsUV9byI//12G6eW1xvAJoXaxqjkCAwEAAaOB9TCB8jAfBgNVHSMEGDAWgBTP",
    "cJ1h6518Lrj3ywJA9wmd/jN0gDBIBgNVHSAEQTA/MD0GCGCBHIbvKgEBMDEwLwYI",
    "KwYBBQUHAgEWI2h0dHA6Ly93d3cuY2ZjYS5jb20uY24vdXMvdXMtMTQuaHRtMDoG",
    "A1UdHwQzMDEwL6AtoCuGKWh0dHA6Ly91Y3JsLmNmY2EuY29tLmNuL1JTQS9jcmwx",
    "MDUyNDMuY3JsMAsGA1UdDwQEAwID6DAdBgNVHQ4EFgQU4fNh2sgYazsKOiox9Jh/",
    "gQaBu/cwHQYDVR0lBBYwFAYIKwYBBQUHAwIGCCsGAQUFBwMEMA0GCSqGSIb3DQEB",
    "BQUAA4IBAQBFvhJB83JzVXyFgOlEiA1lmuyNBr7gPI0vSkYhxzCAZC8A0UueQmR2",
    "Prh8NFIPHgFlTuaWjXY3yJRCo5y5CY5/rpPqz7aYRmxh1rBVkFZpmWqHTgZzQTAw",
    "ZH5d+xo+4YKUyYVFWE5PDh1VakQ83YVpdjE3lGj1hVx56V1wQMg8216DEYlzBmEJ",
    "HtLDnDS31HH9yf0hfxYZXvnvQNX1L2afUiduZHvVB8Giqzg/ImVazjozzf3R2HN9",
    "DcfaLqD87yAoqvKst2ivyn8UW0+E13cKLOVy1UKOEJe0LqkJt9gE9e5+BKtKdr2T",
    "0l4k/ystvs5ruQjCjqEEzkFAvjbpF4X1",
    "-----END CERTIFICATE-----",
  ],
  "\r\n",
);

export const answer = Array.join(
  [
    "txnType=00",
    "respCode=11",
    "merId=777290058110048",
    "txnSubType=00",
    "version=5.1.0",
    `signPubKeyCert=${certificate}`,
    "signMethod=01",
    "encoding=UTF-8",
    "bizType=000201",
    "respMsg=[9100004]Signature verification failed",
    "signature=Z0sJJow4JVaGF6JwD8ORkIGruGVnEongRvlv47yvGbwPQoHxHg33e7QGxDd1B90AvbzQ2hBPm0xc+0dGZLcvOm+3IJawPRFM54eZOQ7QNn1OEucL4N0dD6rPJTKunQEHjp8k+sY68+ruwv/NLb2l+B+Hgk77A/4OuPckWZhk+I2jB4Xx3oTcRg6TflhKwB50/sY7S+7WB3CgAfCON3+spssnNwkK/BkKeYon8qH1JeWbN/f7MxXE0sSnHmyfpUBrQ+/2/GpzszDYUy8/fpOYYw9h4VPSY3lxVaZjD/k20GlLVJ+bmr3WARAE0xs9l+oW+duQPfnIWxiGQK8+iE16cg==",
    "orderId=5b7dd2a746ed58d7dd1404c54fd9c0b1",
    "txnTime=20261221145542",
    "accessType=0",
  ],
  "&",
);
