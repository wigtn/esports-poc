import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 분석 결과는 검색 엔진에 노출하지 않는다 (원본 비기능 요구사항)
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
};

export default nextConfig;
