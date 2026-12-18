import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Authenticated screens stream behind Suspense. There is no database client.
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
