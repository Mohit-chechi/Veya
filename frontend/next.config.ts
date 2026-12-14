import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(process.platform === "win32" && process.env.NODE_ENV === "development"
    ? { experimental: { workerThreads: true } }
    : {}),
};

export default nextConfig;
