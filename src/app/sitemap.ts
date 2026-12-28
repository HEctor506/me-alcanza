import type { MetadataRoute } from "next";
import { urlSitio } from "@/config/sitio";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${urlSitio}/` }];
}
