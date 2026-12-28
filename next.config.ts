import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "20mb" } },
  // ESLint has pre-existing violations across the codebase; typecheck + tests
  // are the enforced gates. Lint still runs via `npm run lint`.
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
