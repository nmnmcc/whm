-- Each address says who has named it. Of those that were there nobody noted it, and most came from the customer.
UPDATE "tickets" SET "copies" = (
  SELECT jsonb_agg(jsonb_build_object('email', "email", 'source', 'customer') ORDER BY "position")
  FROM jsonb_array_elements_text("copies") WITH ORDINALITY AS "named" ("email", "position")
) WHERE "copies" <> '[]';
