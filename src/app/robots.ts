import type { MetadataRoute } from "next";

// AI assistants may read every page (owner, 2026-12-30), so robots.txt allows all bots except on `/api/`.
// Search engines stay out through the noindex tag and header (plan §10), which they must be able to fetch to see.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" } };
}
