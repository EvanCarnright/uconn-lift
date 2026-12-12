# UConn Lift

![CI](https://github.com/EvanCarnright/uconn-lift/actions/workflows/ci.yml/badge.svg)

A full-stack web app for UConn students who lift. It shows the macros for what every dining hall is serving, builds you a plate that fits your protein and calorie goals, and matches you with other students who lift at the same times you do.

**Stack:** Next.js 16 (App Router) + React + TypeScript on the front end, Node.js + Express 5 + PostgreSQL on the back end, Docker Compose to run it all, GitHub Actions for CI.

![Meal planner](docs/planner.png)

## Features

**Dining hall macros.** Every hall and meal, with calories, protein, carbs and fat per serving. Sorted by protein per 100 calories by default so the lean options are at the top. One click logs an item to your day.

**Daily targets.** Enter bodyweight and a goal (cut / maintain / lean bulk) and it sets calories and macros. You can override them with your own numbers.

**Meal planner.** Pick a hall and a meal. It takes what you have left for the day, splits it across the meals you have left, and builds a plate from that menu that gets closest. Protein counts the most, and low-protein high-fat stuff (cookies, fries) only shows up if nothing else fits.

**Gym partners.** Add the times you usually lift, your gym, experience level and split. It ranks other students by how well you'd fit and shows the exact times you're both free. Email addresses are only shared after both people accept.

| Today | Menus | Partners |
|---|---|---|
| ![](docs/dashboard.png) | ![](docs/menu.png) | ![](docs/partners.png) |

## How the interesting parts work

**Plate builder** (`apps/api/src/lib/planner.ts`). Greedy local search: start with an empty plate and keep adding (or removing) half servings, whichever lowers the distance to the target the most, until nothing helps. Distance is a weighted sum of squared relative errors for each macro, with going over punished a bit more than coming in under (except protein). A menu is a few dozen items, so this runs in under a millisecond and doesn't need an LP solver.

**Partner matching** (`apps/api/src/lib/matching.ts`). Each person's weekly schedule is a list of `{day, start, end}` slots. Slots get merged, then a two-pointer sweep finds overlaps of at least 45 minutes. Score out of 100:

- 50 for schedule overlap (full marks at 4+ hours a week together)
- 20 for the same gym
- 20 for the same experience level (10 if one level apart)
- 10 for the same split and goal

No shared time means no match, no matter what else lines up.

**Menu data** (`apps/api/src/scraper/foodpro.ts`). UConn Dining's nutrition site runs on FoodPro. The scraper reads a hall's short menu page (meals, stations, items) and then each item's nutrition label. The label parser works from the page text instead of exact HTML positions, since FoodPro's markup is old nested tables.

## Security

- Passwords hashed with bcrypt (cost 12). Login compares against a dummy hash when the email doesn't exist so response time doesn't reveal which emails have accounts.
- Sessions are HS256 JWTs in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). The algorithm is pinned on verify so `alg: none` tokens get rejected (there's a test for it).
- Sign up requires an `@uconn.edu` email.
- Login and register are rate limited (10 per 15 min per IP).
- Every request body and query is validated with zod. All SQL uses parameters.
- Users can only read or delete their own logs, and only the person who received a partner request can answer it. Both are covered by tests.
- Helmet headers, a 50kb body limit, and the web app proxies `/api` to Express so the browser only talks to one origin.

## Run it

With Docker:

```bash
cp .env.example .env     # set JWT_SECRET
docker compose up --build
docker compose exec api node dist/seed.js   # optional sample data
```

Without Docker (needs Node 22 and Postgres 16):

```bash
npm install
cp .env.example .env
createdb lift
npm run db:migrate
npm run db:seed          # 8 halls, a week of sample menus, 5 demo lifters
npm run dev              # web on :3000, api on :4000
```

The seed data uses typical dining hall portions so the app is usable offline. To load real menus, put each hall's FoodPro `locationNum` (it's in the URL on the nutrition site) into `dining_halls.foodpro_id`, then run:

```bash
npm run scrape -w apps/api                       # every hall, today
npm run scrape -w apps/api -- south 2026-12-14   # one hall, one day
```

Demo lifter logins after seeding: `demo1@uconn.edu` through `demo5@uconn.edu`, password `liftdemo123` (local only).

## Tests

```bash
createdb lift_test
npm test
```

29 tests with Vitest. Unit tests cover the macro math, plate builder, schedule overlap, match scoring and the FoodPro parsers. Integration tests use Supertest against a real Postgres database: sign up and login, forged cookies, menu sorting, logging food, planning a plate, the whole partner request flow, and the permission checks. CI runs them against a Postgres service container, type-checks and builds both apps, and builds the Docker images.

## API

| Method | Path | |
|---|---|---|
| POST | `/auth/register` `/auth/login` `/auth/logout` | |
| GET | `/auth/me` | current user |
| GET | `/dining/halls` | |
| GET | `/dining/menu?hall=south&meal=lunch&sort=density` | sort: density, protein, calories, name |
| GET | `/nutrition/day?date=` | targets, eaten, remaining, log |
| POST | `/nutrition/log` | `{menuItemId, servings}` or a custom item |
| DELETE | `/nutrition/log/:id` | |
| POST | `/nutrition/plan` | `{hall, meal}` returns a suggested plate |
| GET / PUT | `/profile` | |
| GET | `/partners/matches` | |
| GET / POST | `/partners/requests` | |
| PATCH | `/partners/requests/:id` | `{status: "accepted" \| "declined"}` |

## Layout

```
apps/
  api/
    migrations/        SQL schema
    src/
      lib/             macros, planner, matching (pure functions, unit tested)
      routes/          auth, dining, nutrition, profile + partners
      scraper/         FoodPro menu and label parsers
      seed.ts
    test/
  web/
    app/               pages: dashboard, menu, planner, partners, profile, auth
    components/
    lib/api.ts         typed fetch client
docker-compose.yml
```

Not affiliated with UConn Dining Services. Nutrition numbers are estimates, so check the labels if you have allergies.
