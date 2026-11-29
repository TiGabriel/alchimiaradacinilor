# Catalogue and quiz data exports

Tab-separated `COPY … FROM stdin` exports (PostgreSQL) taken from the live catalogue:

| File                                | Contents                                                             |
| ----------------------------------- | -------------------------------------------------------------------- |
| `import_kit_items.sql`              | Which products a kit contains, and how many of each                  |
| `import_product_aroma_profiles.sql` | Aroma profile and intensity per product                              |
| `import_product_needs.sql`          | Needs (relaxare, seară…) per product, with relevance                 |
| `import_product_relations.sql`      | "Îți poate plăcea și" links between products                         |
| `import_product_tags.sql`           | Tags per product                                                     |
| `import_quiz_questions.sql`         | The quiz questions                                                   |
| `import_quiz_answers.sql`           | The answers of each question                                         |
| `import_quiz_answer_*.sql`          | How each answer weighs needs, aroma profiles, tags and product types |

They contain no personal data: the exports of visitors' quiz results were left out on purpose.
The budget question was reworded to match the site without prices ("Cu câte produse vrei să
începi?", migration `20261129120000_no_prices`).

## They depend on the live catalogue

These files only hold links between rows, by id. The rows they point to (products, needs, tags,
aroma profiles, the quiz itself) are **not** included, so they load only into a database that
already has exactly those rows — the one they were exported from. On the local demo database every
id is missing and the import fails on the foreign keys.

## Never run them against production

Production already has this data; loading it again would fail halfway or duplicate rows. They are
kept for reference and for rebuilding a local copy. To get a local database that matches the site,
restore a full read-only export of production instead (see "Local copy of the live catalogue" in
the main README).
