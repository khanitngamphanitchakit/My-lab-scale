import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Let phones and other computers on the office network load the dev server by IP.
  allowedDevOrigins: ["192.168.1.124"],
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  partialPrefetching: true,
  // The site's front page is the customer repair tracking page.
  async redirects() {
    return [{ source: "/", destination: "/track", permanent: false }];
  },
  // The customer tracking page carries the tracking code in its URL: never cache it or leak it to other sites.
  async headers() {
    const privateHeaders = [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: "private, no-store" },
      { key: "X-Robots-Tag", value: "noindex" },
    ];
    return [{ source: "/track", headers: privateHeaders }, { source: "/track/:path*", headers: privateHeaders }];
  },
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
