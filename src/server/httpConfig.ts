/**
 * What next.config.ts sends with every page, kept here so it can be tested.
 * Why each value: docs/decisions/security.md › Security headers, and
 * docs/decisions/groups-members.md › Link preview in chat apps.
 */

/**
 * Programs that read only a page's <head>, so Next.js waits for the title and
 * preview tags instead of streaming them later. The option replaces Next's own
 * list, so this is that list plus Viber; the test fails when Next changes it.
 */
export const HTML_LIMITED_BOTS =
  /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|Viber/;

export function securityHeaders(
  isDev: boolean,
): { key: string; value: string }[] {
  const policy = [
    "default-src 'self'",
    // Inline scripts stay allowed: a nonce would need every page rendered per
    // request, and the static shell can't have one.
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return [
    { key: "Content-Security-Policy", value: policy.join("; ") },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
  ];
}
