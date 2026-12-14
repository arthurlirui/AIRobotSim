import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // dev 跨站校验（blockCrossSiteDEV）只认裸主机名：服务器自认 localhost，
  // 用 127.0.0.1 访问时 Origin 不在默认白名单 → HMR websocket 被 403、
  // Chromium 全系无法水合（页面无交互、demo iframe 永不挂载）。
  // 注意：条目必须是纯 hostname，带协议/端口的 URL 永远匹配不上。
  allowedDevOrigins: ["127.0.0.1", "localhost", "[::1]"],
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
