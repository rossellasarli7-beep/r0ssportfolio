WITH normalized_notes AS (
  SELECT "page",
    regexp_replace(
      regexp_replace(
        regexp_replace(btrim("place"), '\yTrentino[[:blank:]-]+Alto[[:blank:]-]+Adige\y', 'Trentino-Alto Adige', 'gi'),
        '\yAliano-Calanchi\y', 'Aliano – Calanchi', 'gi'
      ),
      '[[:blank:]]*/[[:blank:]]*', ' / ', 'g'
    ) AS "place",
    regexp_replace(
      regexp_replace(btrim("date"), '^luglio[[:blank:]]*[-–][[:blank:]]*settembre\y', 'Luglio–settembre', 'i'),
      '\y([0-9]{4})[[:blank:]]*[-/–][[:blank:]]*([0-9]{2})$', '\1–\2'
    ) AS "date"
  FROM "page_notes"
)
UPDATE "page_notes" AS note
SET "place" = normalized."place", "date" = normalized."date"
FROM normalized_notes AS normalized
WHERE note."page" = normalized."page"
  AND (note."place", note."date") IS DISTINCT FROM (normalized."place", normalized."date");
