import type { WeaverseComponent } from "@weaverse/hydrogen/react-router";
import * as Heading from "~/components/heading";
import * as Link from "~/components/link";
import * as Paragraph from "~/components/paragraph";
import * as SubHeading from "~/components/subheading";
import * as ViewAllButton from "~/components/view-all-button";
import * as AccordionItem from "~/sections/accordion/accordion-item";
import * as AccordionItems from "~/sections/accordion/accordion-items";
import * as AccordionSection from "~/sections/accordion/index";
import * as AccordionInfoGroup from "~/sections/accordion/info-group";
import * as AllProducts from "~/sections/all-products";
import * as Articles from "~/sections/articles";
import * as ArticlesHeaderContainer from "~/sections/articles/articles-header";
import * as ArticlesItems from "~/sections/articles/articles-items";
import * as B2BSignup from "~/sections/b2b-signup";
import * as BlogPost from "~/sections/blog-post";
import * as Blogs from "~/sections/blogs";
import * as CollectionFilters from "~/sections/collection-filters";
import * as CollectionList from "~/sections/collection-list";
import * as CollectionListItems from "~/sections/collection-list/collections-items";
import * as ColumnsWithImages from "~/sections/columns-with-images";
import * as ColumnWithImageItem from "~/sections/columns-with-images/column";
import * as ColumnsWithImagesItems from "~/sections/columns-with-images/items";
import * as CompanyStory from "~/sections/company-story";
import * as CompanyStoryContact from "~/sections/company-story/contact";
import * as CompanyStoryContent from "~/sections/company-story/content";
import * as CompanyStoryImage from "~/sections/company-story/image";
import * as CompanyStorySeparator from "~/sections/company-story/separator";
import * as ContactForm from "~/sections/contact-form";
import * as ContactFormFields from "~/sections/contact-form/form";
import * as Countdown from "~/sections/countdown";
import * as CountDownTimer from "~/sections/countdown/timer";
import * as FeaturedCollections from "~/sections/featured-collections";
import * as FeaturedCollectionHeader from "~/sections/featured-collections/collection-header";
import * as FeaturedCollectionItems from "~/sections/featured-collections/collection-items";
import * as FeaturedProducts from "~/sections/featured-products";
import * as FeaturedProductHeader from "~/sections/featured-products/product-header";
import * as FeaturedProductItems from "~/sections/featured-products/product-items";
import * as HeroImage from "~/sections/hero-image";
import * as HeroVideo from "~/sections/hero-video";
import * as Highlights from "~/sections/highlights";
import * as HighlightsItem from "~/sections/highlights/item";
import * as Hotspots from "~/sections/hotspots";
import * as HotspotsItem from "~/sections/hotspots/item";
import * as ImageGallery from "~/sections/image-gallery";
import * as ImageGalleryItem from "~/sections/image-gallery/image";
import * as ImageGalleryItems from "~/sections/image-gallery/items";
import * as ImageWithProduct from "~/sections/image-with-product";
import * as ImageWithProductCard from "~/sections/image-with-product/product-card";
import * as ImageWithText from "~/sections/image-with-text";
import * as ImageWithTextContent from "~/sections/image-with-text/content";
import * as ImageWithTextImage from "~/sections/image-with-text/image";
import * as Instagram from "~/sections/instagram";
import * as InstagramItem from "~/sections/instagram/item";
import * as JudgemeReview from "~/sections/judgeme-reviews";
import * as JudgemeReviewList from "~/sections/judgeme-reviews/review-list";
import * as JudgemeReviewSummary from "~/sections/judgeme-reviews/review-summary";
import * as LogoList from "~/sections/logo-list";
import * as LogoListItem from "~/sections/logo-list/item";
import * as LogoListItems from "~/sections/logo-list/items";
import * as MainProduct from "~/sections/main-product";
import * as JudgemeStarsRating from "~/sections/main-product/judgeme-stars-rating";
import * as ProductATCButtons from "~/sections/main-product/product-atc-buttons";
import * as ProductBadges from "~/sections/main-product/product-badges";
import * as ProductBreadcrumb from "~/sections/main-product/product-breadcrumb";
import * as ProductBundledVariants from "~/sections/main-product/product-bundled-variants";
import * as ProductCollapsibleDetails from "~/sections/main-product/product-collapsible-details";
import * as ProductPrices from "~/sections/main-product/product-prices";
import * as ProductQuantitySelector from "~/sections/main-product/product-quantity-selector";
import * as ProductStock from "~/sections/main-product/product-stock";
import * as ProductSubscriptionSelector from "~/sections/main-product/product-subscription-selector";
import * as ProductSummary from "~/sections/main-product/product-summary";
import * as ProductTitle from "~/sections/main-product/product-title";
import * as ProductVariantSelector from "~/sections/main-product/product-variant-selector";
import * as ProductVendor from "~/sections/main-product/product-vendor";
import * as MapSection from "~/sections/map";
import * as Multicolumn from "~/sections/multicolumn";
import * as MulticolumnItem from "~/sections/multicolumn/item";
import * as MulticolumnItems from "~/sections/multicolumn/items";
import * as MulticolumnHeader from "~/sections/multicolumn/multicolumn-header";
import * as NewsLetter from "~/sections/newsletter";
import * as NewsLetterForm from "~/sections/newsletter/newsletter-form";
import * as OurTeam from "~/sections/our-team";
import * as OurTeamMembers from "~/sections/our-team/team-members";
import * as Page from "~/sections/page";
import * as PromotionGrid from "~/sections/promotion-grid";
import * as PromotionGridButtons from "~/sections/promotion-grid/buttons";
import * as PromotionGridItem from "~/sections/promotion-grid/item";
import * as RelatedArticles from "~/sections/related-articles";
import * as RelatedArticlesHeader from "~/sections/related-articles/related-articles-header";
import * as RelatedArticlesItems from "~/sections/related-articles/related-articles-items";
import * as RelatedProducts from "~/sections/related-products";
import * as RelatedProductsHeader from "~/sections/related-products/related-products-header";
import * as RichText from "~/sections/rich-text";
import * as SingleProduct from "~/sections/single-product";
import * as SlideShow from "~/sections/slideshow";
import * as SlideShowSlide from "~/sections/slideshow/slide";
import * as Spacer from "~/sections/spacer";
import * as Testimonial from "~/sections/testimonials";
import * as TestimonialHeader from "~/sections/testimonials/header";
import * as TestimonialItem from "~/sections/testimonials/item";
import * as TestimonialItems from "~/sections/testimonials/items";
import * as VariantList from "~/sections/variant-list";
import * as VideoEmbed from "~/sections/video-embed";
import * as VideoEmbedItem from "~/sections/video-embed/video";

export const components: WeaverseComponent[] = [
  SubHeading,
  Heading,
  Paragraph,
  Link,
  // AliReview,
  // AliReviewList,
  AllProducts,
  FeaturedCollections,
  FeaturedCollectionItems,
  FeaturedCollectionHeader,
  BlogPost,
  Blogs,
  Page,
  VideoEmbed,
  VideoEmbedItem,
  HeroImage,
  ImageWithText,
  ImageWithTextContent,
  ImageWithTextImage,
  ColumnsWithImages,
  ColumnsWithImagesItems,
  ColumnWithImageItem,
  HeroVideo,
  MapSection,
  PromotionGrid,
  PromotionGridItem,
  PromotionGridButtons,
  Hotspots,
  HotspotsItem,
  Countdown,
  CountDownTimer,
  NewsLetter,
  NewsLetterForm,
  Blogs,
  BlogPost,
  AllProducts,
  FeaturedProducts,
  FeaturedProductHeader,
  FeaturedProductItems,
  Testimonial,
  TestimonialHeader,
  TestimonialItems,
  TestimonialItem,
  Highlights,
  HighlightsItem,
  RichText,
  Instagram,
  InstagramItem,
  ImageWithProduct,
  ImageWithProductCard,
  ImageGallery,
  ImageGalleryItems,
  ImageGalleryItem,
  MainProduct,
  ProductBreadcrumb,
  ProductBadges,
  ProductVendor,
  ProductTitle,
  ProductPrices,
  ProductStock,
  ProductSummary,
  ProductBundledVariants,
  ProductVariantSelector,
  ProductQuantitySelector,
  ProductATCButtons,
  ProductSubscriptionSelector,
  ProductCollapsibleDetails,
  RelatedProducts,
  RelatedProductsHeader,
  RelatedArticles,
  RelatedArticlesHeader,
  RelatedArticlesItems,
  CollectionFilters,
  CollectionList,
  CollectionListItems,
  SingleProduct,
  JudgemeStarsRating,
  JudgemeReview,
  JudgemeReviewSummary,
  JudgemeReviewList,
  OurTeam,
  OurTeamMembers,
  SlideShow,
  SlideShowSlide,
  Spacer,
  VariantList,
  Articles,
  ArticlesItems,
  ArticlesHeaderContainer,
  ViewAllButton,
  AccordionSection,
  AccordionItems,
  AccordionItem,
  AccordionInfoGroup,
  Multicolumn,
  MulticolumnHeader,
  MulticolumnItems,
  MulticolumnItem,
  ContactForm,
  ContactFormFields,
  LogoList,
  LogoListItems,
  LogoListItem,
  CompanyStory,
  CompanyStoryImage,
  CompanyStoryContent,
  CompanyStorySeparator,
  CompanyStoryContact,
  B2BSignup,
];
