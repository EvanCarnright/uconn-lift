import Link from "next/link";

export default function Home() {
  return (
    <section className="hero">
      <h1>Eat for your lifts at the dining halls.</h1>
      <p className="lead">
        See the macros for everything being served today, get a plate built around your protein and calorie goals, and
        find people at UConn who lift at the same times you do.
      </p>
      <div className="row">
        <Link className="button" href="/register">
          Get started
        </Link>
        <Link className="button secondary" href="/login">
          Log in
        </Link>
      </div>
      <div className="grid3">
        <div className="card">
          <h3>Dining hall macros</h3>
          <p className="muted">Every hall, every meal, sorted by protein per calorie so the lean stuff is up top.</p>
        </div>
        <div className="card">
          <h3>Meal planner</h3>
          <p className="muted">Pick a hall and a meal. It builds a plate that fits what you have left for the day.</p>
        </div>
        <div className="card">
          <h3>Gym partners</h3>
          <p className="muted">Matched by shared free time, gym, experience and split. Emails are only shared once you both say yes.</p>
        </div>
      </div>
    </section>
  );
}
