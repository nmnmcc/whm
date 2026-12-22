/**
 * What OpenSSL made from the keys of the fake, to check the signatures of the
 * plugin against a program that is not its own. They secure nothing.
 */

/** The private key of the app in PKCS #1, as Alipay's key tool writes it for languages other than Java. */
export const appPrivateKeyPkcs1 = `-----BEGIN RSA PRIVATE KEY-----
MIIEowIBAAKCAQEA8QIuquibimhlJGt5VP3KJTFV98UQ8cN8WH2wxwuG2X/2yVN6
UwFV0oUfvVuLdjzmHTHjifwIn3qris1GfKgYBbs6sjASuwhxNEdMCsr4fV4k7viV
SA2KX592zxd9FLdgiHWy2In+02N5oeQ/lNhpbyCZOczLrErW9NpCOd3m9HknE1tt
sAbd9NZAIAbRtmjn4ApiYtp/yqTvxkAQR6Z7ZWqyJR5Q1BnbV6cBMLM3wnn5gcVJ
lydMGjVHejXP+PrhxHdblKK0wWkik/u2mYAPr443PIlQ19mbh6th3wtC6xDbiDe3
DEyqJsK4zQfiHoNa+0qk2UQizODUxUBn8kNvFQIDAQABAoH/Bw+JTniCFgv46pg7
dcH5qh1H53pehLa1beJAy5QK31RgZoWLj+L6ILDFvUZxT4V5OGG9yM0Zc5Kkc+yP
pBdInOJfVdkSs2gL6PwtviM0JHgdnOKrfPDonOSPFoIZqAG3UkggdTeVv5uqdJO7
SSEN9bN+ybK2RNXsdj/usMNPgNn9PN2dGl4SqvbDK7iYjf4GvIqtaA1iQRQBPF+t
DUOEuPsJizt1sdmFT3bsV6tBcNflHq8jZrKh2sRzzmf3ToWWWa10Qteeo7kuTedl
c5bf8Z4HmpidJE9ECQ+Ubx4xUtjnepfV23FQJQgmICPG/T3k8XQDv52XQDBEM9/F
oCmxAoGBAPvKn2/wqaOvjAvP1/FeTK/uhEB9ZfbKn9q6TltCGCDBxN7HtH/UAPbf
XPnrbw/di/nnEeSvNkcWb98Fz4RoxBYYtaeifCuAq2KSJZVylzNzB2cxp+85qIxM
dDSgWdvYID4JlHRTp+DY0OTsshOI1BIhCbyFfZ3wtTULvq+5bQuZAoGBAPUJa7qM
zrCITJYdjCxECGNVmiOqaqCr/D2HjlEpvyfn8kn+4SjTZt8BUx7syVdZBKuG7tl2
EgM6ZZkj5YiQoNAJHbYKKprww+EyJJ2NzKfndqZb6wQpVljJqrXzrRO8Piv2MiJI
wRuoknkr0Jb7bv5F2/KCh7yfb04bHC+yh0zdAoGBAJnGaNM7vs76EmTQXgjKV7mG
yPx92Tz9CN3TtLElT4kJ7ktE2ibLen9LcQQtVlnxK2DHT3VD0LlfqZkieldaiI8a
Li8gHAeRgJoluZBpOJCyas4KVI7UvuxYcQwG9no+p4pb3W+h+8BlikaVjDhD84jS
5phdSpef/3tTHfVCIKfZAoGBAJHX9J3JNzBNP8BNf+PM7m0pQyAdS2+sTerVZviZ
72OyIzy1jpA9G0p6QF30s3Xgzu3E1x7prpjrRhNbEUAyTPTlqCB0dp1X1k6QCMkZ
4AjDtJQZu4zziag5B/laOta3QQ3rcDWFtiJfOCcU1Ac5Sfvf2qTB2kaDYr1LV4Bw
MyWlAoGBAKRWGRwSMKUQuTgGjqRjYizzcM514KNofm1TLl2Qq4yr5mvslEfhJ0nk
6GcdZR8xlq4kR/6HjyLfBR7N9Qe8TQ10KlURPT6LonMfJmxTqsO38emeJqYhS8q9
tdxyXKh5RqXX9DdfV2axqhGjq3N+0v8cXgRY2+WVneGXJWkvtc9h
-----END RSA PRIVATE KEY-----`;

/** The example of Alipay's guide to signing, sorted as it is signed. */
export const example = `app_id=20135234674&biz_content={"total_amount":"10.08", "buyer_id":"2088123456781234", "discount_amount":""}&method=alipay.trade.create&sign_type=RSA2&timestamp=2019-01-01 08:09:33`;

/** `openssl dgst -sha256 -sign` of the example with the private key of the app, in Base64. */
export const exampleSignature =
  "TbnCci44GySd5iThNY9k7VixlF6vIJHOlZN68tdlEZbCkQASOq0XKgIrM76nqibmi7ZfDs8+ZyYmmpFBpfBr/PoMVKRpe9WrxUNSIABfLaVAZzZ7PuVaj7DKxacWTJA76NKRRCLQ3epXxl6O7QhLRADXfcrH0WFavx/rNqn7KgzdW8Kw6ucS8KoZvL3Y4U6gLsUG5/zYQbQ8Kf8L+1wplf6zpwK9NwQndnZAfSwXNGLV/kRrzaE2WRoitij+d6sTvaqMh2y9VKIe3WGZ496hl/bA2uR3nu4CtS3WpPmWRUxnAKnBGXjZD0MAfMeAstHyrCv90Kh8SV15MjXsShL1wQ==";
