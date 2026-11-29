import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "*.devtunnels.ms",
    "192.168.*.*",
  ],
  experimental: {
    serverActions: {
      allowedOrigins: [
        "localhost:3000",
        "*.devtunnels.ms",
        "192.168.*.*",
      ],
    },
  },
};

export default nextConfig;
