import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Authenticated screens stream behind Suspense.
  cacheComponents: true,
  serverExternalPackages: ["firebase-admin", "nodemailer"],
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
