-- The country of the company is that of its address. An address without a country is left out, as it has none.
UPDATE "settings" SET "value" = CASE
    WHEN jsonb_typeof("value" -> 'companyAddress') = 'object' AND jsonb_typeof("value" -> 'companyCountry') = 'string'
        THEN jsonb_set("value", '{companyAddress,country}', "value" -> 'companyCountry')
    ELSE "value" - 'companyAddress'
END - 'companyCountry'
WHERE "key" = 'settings';
