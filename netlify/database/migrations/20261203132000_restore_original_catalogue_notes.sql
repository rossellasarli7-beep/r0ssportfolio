WITH restored_notes AS (
  SELECT note."page",
    CASE
      WHEN note."page" = 10 AND note."place" = 'Vienna / Roma / Aliano – Calanchi'
        THEN 'Vienna / Roma / Aliano-Calanchi'
      ELSE note."place"
    END AS "place",
    CASE
      WHEN note."date" = original.formatted_date THEN original.original_date
      ELSE note."date"
    END AS "date"
  FROM "page_notes" AS note
  JOIN (VALUES
    (2, 'Ottobre 2025–26', 'Ottobre 2025-26'),
    (3, 'Luglio–settembre 2023', 'Luglio-Settembre 2023'),
    (7, 'Luglio–settembre 2024–25', 'Luglio-Settembre 2024/25'),
    (8, '2024–25', '2024-25'),
    (9, '2024–25', '2024-25'),
    (10, '2023–24', '2023-24'),
    (11, '2025–26', '2025-26'),
    (12, 'Luglio–settembre 2024 / agosto 2025', 'luglio-settembre 2024 / agosto 2025'),
    (13, '2024–26', '2024-26')
  ) AS original("page", formatted_date, original_date) ON original."page" = note."page"
)
UPDATE "page_notes" AS note
SET "place" = restored."place", "date" = restored."date"
FROM restored_notes AS restored
WHERE note."page" = restored."page"
  AND (note."place", note."date") IS DISTINCT FROM (restored."place", restored."date");
