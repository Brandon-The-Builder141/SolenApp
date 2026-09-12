import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only the authenticated phone tunnel may load development assets remotely.
  allowedDevOrigins: ["lung-lane-are-necklace.trycloudflare.com"],
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
