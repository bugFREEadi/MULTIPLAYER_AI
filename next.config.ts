import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const root = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Parent-directory package-lock.json must not become Turbopack root.
  turbopack: {
    root,
  },
};

export default nextConfig;
