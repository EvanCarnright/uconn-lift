-- users and auth
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- lifting profile, also used for partner matching
CREATE TABLE IF NOT EXISTS profiles (
  user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bodyweight_lb   NUMERIC(5,1),
  goal            TEXT NOT NULL DEFAULT 'maintain' CHECK (goal IN ('cut', 'maintain', 'bulk')),
  experience      TEXT NOT NULL DEFAULT 'beginner' CHECK (experience IN ('beginner', 'intermediate', 'advanced')),
  split           TEXT NOT NULL DEFAULT 'full_body',
  gym             TEXT NOT NULL DEFAULT 'rec_center',
  -- [{ "day": 0-6, "start": minutes from midnight, "end": minutes }]
  availability    JSONB NOT NULL DEFAULT '[]'::jsonb,
  bio             TEXT NOT NULL DEFAULT '',
  open_to_partner BOOLEAN NOT NULL DEFAULT false,
  -- optional manual overrides for daily targets
  target_calories INTEGER,
  target_protein  INTEGER,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- dining halls and what they serve each day
CREATE TABLE IF NOT EXISTS dining_halls (
  id         SERIAL PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  foodpro_id TEXT
);

CREATE TABLE IF NOT EXISTS menu_items (
  id         SERIAL PRIMARY KEY,
  hall_id    INTEGER NOT NULL REFERENCES dining_halls(id) ON DELETE CASCADE,
  served_on  DATE NOT NULL,
  meal       TEXT NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner')),
  station    TEXT NOT NULL DEFAULT '',
  name       TEXT NOT NULL,
  serving    TEXT NOT NULL DEFAULT '1 serving',
  calories   NUMERIC(6,1) NOT NULL,
  protein_g  NUMERIC(5,1) NOT NULL,
  carbs_g    NUMERIC(5,1) NOT NULL,
  fat_g      NUMERIC(5,1) NOT NULL,
  UNIQUE (hall_id, served_on, meal, name)
);
CREATE INDEX IF NOT EXISTS menu_items_lookup ON menu_items (hall_id, served_on, meal);

-- what each user ate
CREATE TABLE IF NOT EXISTS food_logs (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  eaten_on     DATE NOT NULL,
  menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
  name         TEXT NOT NULL,
  servings     NUMERIC(4,2) NOT NULL DEFAULT 1 CHECK (servings > 0),
  calories     NUMERIC(7,1) NOT NULL,
  protein_g    NUMERIC(6,1) NOT NULL,
  carbs_g      NUMERIC(6,1) NOT NULL,
  fat_g        NUMERIC(6,1) NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_logs_user_day ON food_logs (user_id, eaten_on);

-- gym partner requests
CREATE TABLE IF NOT EXISTS partner_requests (
  id         SERIAL PRIMARY KEY,
  from_user  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (from_user, to_user),
  CHECK (from_user <> to_user)
);
