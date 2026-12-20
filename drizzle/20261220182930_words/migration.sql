CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
-- What texts are compared by when someone looks for one: without capitals, without accents, and without the widths that
-- letters have in East Asia. It gives the same in every database, whatever locale that has, so that indexes can hold it.
CREATE FUNCTION folded(value text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN lower(regexp_replace(normalize(value, NFKD), '[\u0300-\u036f]', '', 'g') COLLATE pg_c_utf8);
