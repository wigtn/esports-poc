import type { MetadataRoute } from "next";

/** 검색 엔진 전체 차단 (§4.5) */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
