import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // the browser only ever talks to the Next server, which forwards /api/* to Express.
  // same origin means the session cookie just works and there's no CORS to deal with.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/:path*` }];
  },
  poweredByHeader: false,
  output: "standalone",
};

export default nextConfig;
