-- The parts of the first page say of themselves whether they are shown, and the headline is one of them.
UPDATE "settings" SET "value" = jsonb_set("value", '{startParts}', '[{"part": "headline", "isShown": true}]' || coalesce(
  (SELECT jsonb_agg(jsonb_build_object('part', part, 'isShown', true) ORDER BY place)
   FROM jsonb_array_elements_text("value" -> 'startParts') WITH ORDINALITY AS one (part, place)), '[]'))
WHERE "key" = 'settings' AND jsonb_typeof("value" -> 'startParts') = 'array';
--> statement-breakpoint
UPDATE "setting_versions" SET "value" = jsonb_set("value", '{startParts}', '[{"part": "headline", "isShown": true}]' || coalesce(
  (SELECT jsonb_agg(jsonb_build_object('part', part, 'isShown', true) ORDER BY place)
   FROM jsonb_array_elements_text("value" -> 'startParts') WITH ORDINALITY AS one (part, place)), '[]'))
WHERE jsonb_typeof("value" -> 'startParts') = 'array';
--> statement-breakpoint
UPDATE "setting_drafts" SET "value" = '[{"part": "headline", "isShown": true}]' || coalesce(
  (SELECT jsonb_agg(jsonb_build_object('part', part, 'isShown', true) ORDER BY place)
   FROM jsonb_array_elements_text("value") WITH ORDINALITY AS one (part, place)), '[]')
WHERE "rule" = 'startParts';
