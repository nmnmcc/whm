# @nmnmcc/wsctl-hmrc

Asks HMRC whether a VAT number of the United Kingdom, one that begins with GB, is valid, and to whom it belongs. If your
own VAT number is a British one and is in the settings of wsctl, each answer comes with a consultation number that
proves your question. Numbers of Northern Ireland that begin with XI are VIES's.

## Settings

- **Client ID** and **Client secret**: of your application in the HMRC Developer Hub.
- **Test environment**: asks test-api.service.hmrc.gov.uk, which knows only invented numbers. It needs an application
  of its own there.

## At HMRC

Register an application in the HMRC Developer Hub (https://developer.service.hmrc.gov.uk) and subscribe it to the API
"Check a UK VAT number", version 2. It needs no address to come back to, as wsctl signs in as the application itself.
