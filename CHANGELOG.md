# @weaverse/maison

## 2026.12.9

First release since `v2026.11.10`. Everything merged to `main` between 2026-11-20 and 2026-12-08 ([#11](https://github.com/Weaverse/maison/pull/11), [#10](https://github.com/Weaverse/maison/pull/10), [#17](https://github.com/Weaverse/maison/pull/17), [#28](https://github.com/Weaverse/maison/pull/28)).

Maison now runs on Hydrogen 2026.10 (`@shopify/hydrogen` 2026.10.4) and `@weaverse/hydrogen` 6.7.0 ([#8](https://github.com/Weaverse/maison/issues/8)), and adds support for more of Agent Ready's checks for AI shopping agents ([#19](https://github.com/Weaverse/maison/issues/19)). Requires Node `^22.18.0 || ^24.11.0`.

### After you deploy

- Signed-in customers are signed out once, and B2B buyers pick their company location again once: sessions and stored locations from the previous version are not read.

### B2B

- A signed-in buyer's order always goes through B2Bridge: Shopify checkout links (`/checkout`, cart permalinks, the product page's Shop Pay button) now lead such a buyer to the cart, where B2Bridge prices it and raises the draft order. Guests check out with Shopify as before.
- When B2Bridge cannot be reached, the product page says the wholesale price is unavailable instead of showing Shopify's price.
- A cart link opened by a B2B buyer adds to their cart instead of replacing it, so an unpaid invoice can still be settled.
- Signing out forgets the buyer's company location and lets go of their cart on that browser; a company location is kept per customer.
- A B2B buyer is priced for their company location: B2Bridge gets the location and its market (from the location's country, not the page's locale), so the location's price list applies, and the product page, the cart and the B2Bridge invoice are in that market's currency (B2Bridge headless API v1.1). Order-limit amounts are shown in the shop's currency, as B2Bridge checks them.
- A buyer with several company locations who has not chosen one orders for their first location until they choose.

### Storefront design

- The announcement bar, the navigation and the footer start on the same column at every breakpoint ([#17](https://github.com/Weaverse/maison/pull/17)).
- Product card titles are no longer clipped at their corners, the main product image shows a loading tile, popups share one 16px corner radius, and the newsletter Send button follows the theme's Secondary button settings ([#10](https://github.com/Weaverse/maison/pull/10), [#17](https://github.com/Weaverse/maison/pull/17)).
- The empty cart drawer no longer has extra space above its best sellers ([#17](https://github.com/Weaverse/maison/pull/17)).
- Form fields use the normal text size on touch devices other than iOS; iOS keeps 16px so the page does not zoom on focus ([#10](https://github.com/Weaverse/maison/pull/10)).

### Shopping experience

- Removing a product from the cart and adding it straight back no longer shows it twice for a moment ([#10](https://github.com/Weaverse/maison/pull/10)).
- Prices are formatted for the page's language (for example `1.000.000 ₫` on `/vi-vn`).
- The cart runs on Hydrogen's cart store: changes show at once and roll back if Shopify refuses them. A cart change stops with an error when the cart cannot be moved to the buyer's country, identity or company location.
- Pagination links use `?after=`/`?before=`; old `?cursor=` links redirect.
- Changing country reloads the page in the new market.
- An empty order note now clears the note.
- A discount link (`/discount/CODE`) Shopify refuses answers with an error page instead of redirecting as if it had applied.
- `/.well-known/ucp` serves the store's UCP profile, and every page advertises it (`<link rel="ucp">` in the head and a `Link: </.well-known/ucp>; rel="ucp"` header), so AI shopping agents can discover the store.

### Search engines, social cards and AI agents

- `/agents.md`, `/llms.txt` and `/llms-full.txt` give AI agents the store's instructions as Markdown: how to reach its UCP profile, the sitemap and the published policies. When Shopify serves its own file for the store, its links point at the storefront instead ([#23](https://github.com/Weaverse/maison/issues/23)).
- Product pages carry the Open Graph and Twitter card tags (`og:type`, `og:site_name`, `og:image`, `twitter:card`, `twitter:image`) with the product's featured image, and ask for a large image card (`summary_large_image`); how a shared link looks is up to each platform. Home, page and article pages carry `og:type` and `og:site_name` too ([#21](https://github.com/Weaverse/maison/issues/21)).
- Product structured data no longer lists an empty image when a product has none.
- robots.txt no longer tells crawlers to skip `/policies/` ([#22](https://github.com/Weaverse/maison/issues/22)).

To have your Terms of Service and Refund Policy listed in `/llms.txt` and reachable at `/policies/...`, publish them in Shopify admin (Settings → Policies).

### Accounts

- Fixed signing out, and adding or editing an address, which the new Customer Account API would otherwise have broken.
- A customer whose session Shopify no longer accepts is asked to sign in again.

### Analytics

- Shopify analytics and the Google Tag Manager events (`page_viewed`, `product_viewed`, `cart_updated`) now go through Shopify's Customer Privacy consent. Without a privacy banner, visitors in regions that require consent send none of these events; enable Shopify's banner if you need them. GTM itself still loads on every page.
- Cart events (`cart_updated`, add and remove) are sent again.

### Theme settings

- The announcement bar and the footer each own their social icons now: a row of
  slots, every slot picking a mark and a link, with a count deciding how many
  are on screen. The four settings that used to feed both rows —
  `socialInstagram`, `socialX`, `socialLinkedIn`, `socialFacebook` — no longer
  appear in Studio. A row whose own slots are all empty still reads them, so a
  shop that upgrades keeps its icons, but the links are worth re-entering in
  the new fields: the fallback ends for a row as soon as one of its slots has a
  link ([#10](https://github.com/Weaverse/maison/pull/10)).

### Development

- Linting and formatting moved from Biome to Vite+ (Oxlint and Oxfmt): run `npm run check` and `npm run check:fix` ([#11](https://github.com/Weaverse/maison/pull/11)).

### Known limitations

- A buyer who opens Shopify's own checkout URL directly can still check out at Shopify's price; blocking that needs a rule on the Shopify side.
- B2Bridge prices are shown on the product page only, as before.

## 2026.11.10

First release since `v2026.6.12`. Everything merged to `main` between 2026-08-20 and 2026-11-09.

### Storefront design

- Refreshed the visual system, the home page sections and the page layout, including a reworked footer, announcement bar and product gallery, and new Highlights, Instagram, Image with product and Rich text sections.
- Rebuilt testimonials as a carousel and gave featured collections an editorial layout with grid and carousel displays.

### Shopping experience

- Reworked the collection, product, cart and search surfaces to the approved designs: cart order summary and pre-discount subtotal, variant table layouts for tablet and desktop, collection card product counts, sort dropdown, related products header and the mobile search bar.

### B2B

- Pricing, checkout and settlement for the B2B cart now run through B2Bridge, with buyer- and market-scoped price caching and draft orders that are never raised twice for the same cart.

### Carts and accounts

- Fixed the case where signing in as a second account on the same browser exposed the previous shopper's cart, checkout attributes and company-location pricing.
- Removing several cart lines in quick succession no longer brings a deleted line back on screen.

### Content and setup

- Every section preset and default now ships placeholder content only, so a new project starts from clean presets instead of demo data.
- Localised the storefront: locale-prefixed cart and quick-shop requests, translated newsletter and shipping copy, editable footer and quick-shop labels from theme settings, and corrected sitemap URLs.
- Judge.me and Klaviyo surfaces are integration-ready: tokens stay server-side and the surfaces stay hidden until a token is present.
- Added the setup, section and third-party integration guides.

### Maintenance

- Pinned `@shopify/hydrogen` to the 2026.4 line and held `motion-dom` below the release that dropped `activeAnimations`.
- Automated the `worker-deploy` branch sync.

## 1.0.0

### Initial Independent Release

Maison is now an independent Hydrogen theme, moving away from its original fork ancestry. This release marks a significant milestone with a completely modernized tech stack and refactored architecture.

### Key Features

- **Visual Building with Weaverse**: Full integration with the Weaverse visual page builder for Hydrogen.
- **Modern Tech Stack**:
  - **React Router 7**: Leveraging the latest features for routing and data loading.
  - **Tailwind CSS v4**: Utilizing the newest utility-first CSS framework.
  - **TypeScript**: Strict type safety throughout the project.
  - **Biome**: Fast and efficient linting and formatting.
- **Component Architecture**:
  - **Ref-as-props Pattern**: Simplified component communication and improved API consistency.
  - **Radix UI**: Accessible UI primitives for complex components.
  - **Zustand**: Efficient state management for global UI state.
- **Shopify Features**:
  - **Customer Account API**: Support for the new OAuth-based customer accounts.
  - **Storefront API**: Optimized queries and fragments for high-performance storefronts.
  - **Combined Listings**: Intelligent product grouping and filtering logic.
- **Performance**:
  - **Parallel Data Loading**: Efficient server-side fetching in route loaders.
  - **View Transitions**: Smooth animations using native browser APIs.
- **Testing**: Comprehensive E2E coverage with Playwright.

### Refactoring & Improvements

- Migrated all components from `forwardRef` to standard functional components with `ref` props.
- Enhanced search experience with faceted filtering and sorting.
- Replaced third-party carousel libraries with native CSS scroll where appropriate for better performance.
- Streamlined project structure and documentation.
