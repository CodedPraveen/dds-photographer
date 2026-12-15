import { siteConfig } from "@/config/site";

export default function robots() {
    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                disallow: [
                    "/admin/",
                    "/api/admin/",
                    "/gallery/",
                ],
            },
        ],
        sitemap: `${siteConfig.url.origin}/sitemap.xml`,
    };
}