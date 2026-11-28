INSERT INTO "plans" ("name", "girl_ai_daily_limit", "max_contacts") VALUES
  ('Free', 20, 5),
  ('Premium', 200, 20),
  ('Organization', 1000, 100)
ON CONFLICT ("name") DO NOTHING;
