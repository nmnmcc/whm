-- The address of the company has parts, as electronic invoices name its city and postcode apart. The lines that were
-- written become its first three lines, and the operator fills in the rest.
UPDATE settings
SET value = jsonb_set(
  value,
  '{companyAddress}',
  coalesce(
    (
      SELECT jsonb_build_object(
        'area', '', 'locality', '', 'district', '', 'postcode', '', 'sortingCode', '', 'lines', jsonb_agg(line ORDER BY place)
      )
      FROM (
        SELECT btrim(line) AS line, place
        FROM unnest(string_to_array(value ->> 'companyAddress', E'\n')) WITH ORDINALITY AS written(line, place)
        WHERE btrim(line) <> ''
        ORDER BY place
        LIMIT 3
      ) AS kept
      HAVING count(*) > 0
    ),
    'null'::jsonb
  )
)
WHERE key = 'settings' AND jsonb_typeof(value -> 'companyAddress') = 'string';
