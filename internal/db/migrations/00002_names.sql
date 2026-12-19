-- +goose Up
-- How a person is called, in one place: the family name comes first, and
-- without a space, in Chinese, Japanese and Korean.
ALTER TABLE clients ADD COLUMN name TEXT NOT NULL GENERATED ALWAYS AS (
    CASE WHEN first_name ~ '^[\u3040-\u9fff\uac00-\ud7af]' AND last_name ~ '^[\u3040-\u9fff\uac00-\ud7af]'
         THEN last_name || first_name ELSE first_name || ' ' || last_name END) STORED;
ALTER TABLE contacts ADD COLUMN name TEXT NOT NULL GENERATED ALWAYS AS (
    CASE WHEN first_name ~ '^[\u3040-\u9fff\uac00-\ud7af]' AND last_name ~ '^[\u3040-\u9fff\uac00-\ud7af]'
         THEN last_name || first_name ELSE first_name || ' ' || last_name END) STORED;

-- +goose Down
ALTER TABLE contacts DROP COLUMN name;
ALTER TABLE clients DROP COLUMN name;
