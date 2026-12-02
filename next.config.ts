import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Images are plain <img> tags (Blob or Wikimedia URLs), no next/image optimisation needed.
  poweredByHeader: false,
};

export default nextConfig;
