import type { MetadataRoute } from "next";
import { BRAND_NAME, BRAND_SHORT_NAME, BRAND_TAGLINE } from "@/components/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: BRAND_SHORT_NAME,
    description: BRAND_TAGLINE,
    start_url: "/",
    display: "browser",
    background_color: "#060919",
    theme_color: "#060919",
    icons: [
      { src: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
