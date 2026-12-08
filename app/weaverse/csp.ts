import type { ContentSecurityPolicyDirectives } from "@shopify/hydrogen";
import { getWeaverseStudioCspDirectives } from "@weaverse/hydrogen/react-router";

/**
 * Third-party origins the theme's sections and integrations load from:
 * YouTube and Vimeo embeds, Google Maps, Google Tag Manager / Analytics,
 * AliReviews and jsDelivr.
 *
 * Classic Hydrogen's policy left images, media and frames to `default-src`,
 * so listing these there was enough. Hydrogen 2026.10's policy sets those
 * directives itself, and they take precedence over `default-src`, so the
 * list extends each of them to keep allowing what it allowed before.
 */
const THEME_SOURCES = [
  "data:",
  "*.youtube.com",
  "*.youtu.be",
  "*.vimeo.com",
  "*.google.com",
  "*.google-analytics.com",
  "*.googletagmanager.com",
  "cdn.alireviews.io",
  "cdn.jsdelivr.net",
  "*.alicdn.com",
];

/** The theme's additions to Hydrogen's default policy; arrays extend it. */
const THEME_DIRECTIVES = {
  defaultSrc: THEME_SOURCES,
  imgSrc: THEME_SOURCES,
  mediaSrc: THEME_SOURCES,
  frameSrc: THEME_SOURCES,
  connectSrc: ["vimeo.com", "*.google-analytics.com"],
} satisfies ContentSecurityPolicyDirectives;

/**
 * The theme's CSP directives, plus Weaverse Studio's inside Studio.
 *
 * The Studio sources come from the SDK, which adds the Studio origin only
 * when `weaverseHost` is a trusted Studio host. The previous policy added
 * whatever host the query string named, and let any page frame the store in
 * design mode; a crafted `?weaverseHost=` can no longer widen the policy.
 */
export function getCspDirectives(
  request: Request,
): ContentSecurityPolicyDirectives {
  const directives: ContentSecurityPolicyDirectives = { ...THEME_DIRECTIVES };
  const studio = getWeaverseStudioCspDirectives(request);
  for (const key of Object.keys(studio) as (keyof typeof studio)[]) {
    directives[key] = [...(directives[key] ?? []), ...(studio[key] ?? [])];
  }
  return directives;
}
