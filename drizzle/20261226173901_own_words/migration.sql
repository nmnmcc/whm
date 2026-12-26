-- What the operator says in place of a text goes with what that said when it was written, which nobody noted so far.
UPDATE "settings" SET "value" = jsonb_set("value", '{ownWords}', coalesce((
  SELECT jsonb_object_agg(own."key", coalesce((
    SELECT jsonb_object_agg(word."key", jsonb_build_object('text', word."value", 'usual', NULL))
    FROM jsonb_each(own."value") AS word
  ), '{}'))
  FROM jsonb_each("value" -> 'ownWords') AS own
), '{}'))
WHERE "key" = 'settings' AND jsonb_typeof("value" -> 'ownWords') = 'object';
