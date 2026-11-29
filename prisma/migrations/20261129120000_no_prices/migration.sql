-- No prices on the site (docs/DECISIONS.md D-093). Product prices are kept, not dropped.
--
-- 1. New products no longer ask for a price: the column gets a default.
-- 2. The quiz budget question ("buget", answers in lei) becomes "how many products", with no
--    amounts. Matched by key, so it is a no-op where that question does not exist. Answers keep
--    their ids, so stored quiz results stay valid; results that chose "Între 60 și 150 lei" now
--    point to "Nu contează".
--
-- Rollback: ALTER TABLE "products" ALTER COLUMN "price" DROP DEFAULT;
--           the quiz texts can be restored from prisma/seed/data/quiz.ts in git history.

-- AlterTable
ALTER TABLE "products" ALTER COLUMN "price" SET DEFAULT 0;

-- Answers that will be merged away: re-point their results, then remove them.
INSERT INTO "quiz_result_answers" ("resultId", "answerId")
SELECT ra."resultId", keep."id"
FROM "quiz_result_answers" ra
JOIN "quiz_answers" old ON old."id" = ra."answerId" AND old."key" = '60-150'
JOIN "quiz_questions" q ON q."id" = old."questionId" AND q."key" = 'buget'
JOIN "quiz_answers" keep ON keep."questionId" = q."id" AND keep."key" = 'nu-conteaza'
ON CONFLICT DO NOTHING;

DELETE FROM "quiz_answers" a
USING "quiz_questions" q
WHERE a."questionId" = q."id" AND q."key" = 'buget' AND a."key" = '60-150';

-- "Până în 60 lei" → start small.
UPDATE "quiz_answers" a
SET "key" = '1-2-produse', "text" = 'Vreau să încep cu 1–2 produse', "position" = 0,
    "maxPrice" = NULL, "updatedAt" = CURRENT_TIMESTAMP
FROM "quiz_questions" q
WHERE a."questionId" = q."id" AND q."key" = 'buget' AND a."key" = 'sub-60';

-- It used to rely on the price ceiling alone; give it the product-type signal instead.
INSERT INTO "quiz_answer_product_types" ("answerId", "productType", "weight")
SELECT a."id", t."type"::"ProductType", 1
FROM "quiz_answers" a
JOIN "quiz_questions" q ON q."id" = a."questionId" AND q."key" = 'buget'
CROSS JOIN (VALUES ('INDIVIDUAL_OIL'), ('BLEND')) AS t("type")
WHERE a."key" = '1-2-produse'
ON CONFLICT DO NOTHING;

-- "Peste 150 lei" → a fuller set (its kit/diffuser weights are kept as they are).
UPDATE "quiz_answers" a
SET "key" = 'set-complet', "text" = 'Vreau un set mai complet', "position" = 1,
    "maxPrice" = NULL, "updatedAt" = CURRENT_TIMESTAMP
FROM "quiz_questions" q
WHERE a."questionId" = q."id" AND q."key" = 'buget' AND a."key" = 'peste-150';

UPDATE "quiz_answers" a
SET "position" = 2, "maxPrice" = NULL, "updatedAt" = CURRENT_TIMESTAMP
FROM "quiz_questions" q
WHERE a."questionId" = q."id" AND q."key" = 'buget' AND a."key" = 'nu-conteaza';

-- Any other answer: no amounts left anywhere.
UPDATE "quiz_answers" SET "maxPrice" = NULL WHERE "maxPrice" IS NOT NULL;

UPDATE "quiz_questions"
SET "key" = 'cate-produse', "text" = 'Cu câte produse vrei să începi?', "helpText" = NULL,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'buget';

-- 3. The button is now "Vezi prețul pe doTERRA": keep the stored referral disclosure in step.
UPDATE "site_settings"
SET "value" = replace("value"::text, 'Cumpără de pe doTERRA', 'Vezi prețul pe doTERRA')::jsonb,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'affiliate' AND "value"::text LIKE '%Cumpără de pe doTERRA%';
