import { siteConfig } from "@/config/site";

export default function sitemap() {
    const baseUrl = siteConfig.url.origin;

    return [
        {
            url: baseUrl,
            lastModified: new Date(),
            changeFrequency: "weekly",
            priority: 1,
        },
    ];
}