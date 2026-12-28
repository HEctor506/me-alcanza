import type { MetadataRoute } from "next";
import { indexable, urlSitio } from "@/config/sitio";

export default function robots(): MetadataRoute.Robots {
  return indexable
    ? { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${urlSitio}/sitemap.xml` }
    : { rules: { userAgent: "*", disallow: "/" } };
}
