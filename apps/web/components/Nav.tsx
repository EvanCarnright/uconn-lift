"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";

const LINKS = [
  ["/dashboard", "Today"],
  ["/menu", "Menus"],
  ["/planner", "Plan a meal"],
  ["/partners", "Gym partners"],
  ["/profile", "Profile"],
] as const;

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const loggedOutPage = path === "/" || path === "/login" || path === "/register";

  async function logout() {
    await api("/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <header className="nav">
      <div className="container nav-inner">
        <Link href={loggedOutPage ? "/" : "/dashboard"} className="brand">
          UConn<span>Lift</span>
        </Link>
        {!loggedOutPage && (
          <nav>
            {LINKS.map(([href, label]) => (
              <Link key={href} href={href} className={path.startsWith(href) ? "active" : ""}>
                {label}
              </Link>
            ))}
            <button className="link" onClick={logout}>
              Log out
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}
