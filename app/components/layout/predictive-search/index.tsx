import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import {
  useThemeSettings,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "react-router";
import { Image } from "~/components/image";
import Link from "~/components/link";
import { RevealUnderline } from "~/components/reveal-underline";
import { ScrollArea } from "~/components/scroll-area";
import { usePredictiveSearch } from "~/hooks/use-predictive-search";
import type { NormalizedPredictiveSearchResultItem } from "~/types/predictive-search";
import { cn } from "~/utils/cn";
import { PredictiveSearchForm } from "./search-form";

export let toggleSearchDrawer = (_open: boolean) => {
  /* */
};

export function PredictiveSearchButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const params = useParams();

  toggleSearchDrawer = setOpen;

  // close the dialog when the location changes, aka when the user navigates to a search result page.
  useEffect(() => {
    setOpen(false);
  }, [location]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        asChild
        // `xl`, not `lg`: the header hands over to its desktop layout at `xl`
        // — the hamburger, the desktop menu and the left-hand search button
        // all switch there. Appearing at `lg` left two search icons between
        // the two breakpoints.
        className="hidden h-8 w-8 items-center justify-center focus-visible:outline-hidden xl:flex"
      >
        <button type="button">
          <MagnifyingGlassIcon className="h-5 w-5" />
        </button>
      </Dialog.Trigger>
      <AnimatedSearchDrawer open={open}>
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-2 px-5 pb-6">
            <Dialog.Title asChild className="text-base">
              <span className="font-medium">{t("search.label")}</span>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="p-2"
                aria-label={t("search.closeDrawer")}
              >
                <XIcon className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-hidden">
            {/* The form is a plain <form> with no height of its own, so without
                this the drawer's height stops here and nothing below it can
                size against the panel — which is what kept the results from
                scrolling. */}
            <PredictiveSearchForm className="predictive-search-form h-full">
              {({ fetchResults, inputRef }) => (
                <SearchContent
                  fetchResults={fetchResults}
                  inputRef={inputRef}
                  params={params}
                />
              )}
            </PredictiveSearchForm>
          </div>
        </div>
      </AnimatedSearchDrawer>
    </Dialog.Root>
  );
}

function AnimatedSearchDrawer({ open, children }) {
  const { t } = useTranslation();
  return (
    <Dialog.Portal forceMount>
      <AnimatePresence>
        {open && (
          <>
            <Dialog.Overlay forceMount>
              <motion.div
                className="fixed inset-0 z-10 bg-black/50 backdrop-blur-xs"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
            </Dialog.Overlay>
            <Dialog.Content
              forceMount
              onCloseAutoFocus={(e) => e.preventDefault()}
              className="fixed inset-y-0 right-0 z-10"
              aria-describedby={undefined}
            >
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{
                  type: "spring",
                  damping: 25,
                  stiffness: 150,
                }}
                className="w-[calc(100vw-24px)] md:max-w-[384px] bg-background py-4 h-full"
              >
                {children}
              </motion.div>
            </Dialog.Content>
          </>
        )}
      </AnimatePresence>
    </Dialog.Portal>
  );
}

function SearchContent({ fetchResults, inputRef, params }) {
  const { t } = useTranslation();
  const { results } = usePredictiveSearch();
  const queries = results?.find(({ type }) => type === "queries");
  const suggestions = queries?.items || [];

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-4">
        <div className="flex items-center gap-3 rounded-lg border border-line-subtle bg-[#F2F0EE] px-4">
          <MagnifyingGlassIcon className="h-4 w-4 shrink-0" />
          <input
            name="q"
            type="search"
            onChange={(e) => fetchResults(e.target.value)}
            onFocus={(e) => fetchResults(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const query = e.currentTarget.value.trim();
                if (query) {
                  const locale = params.locale ? `/${params.locale}` : "";
                  window.location.href = `${locale}/search?q=${encodeURIComponent(query)}`;
                }
              }
            }}
            placeholder={t("search.label")}
            ref={inputRef}
            autoComplete="off"
            className="h-full w-full bg-transparent py-3 text-sm focus-visible:outline-hidden"
          />
          {inputRef.current?.value && (
            <button
              type="button"
              className="shrink-0 p-1 text-gray-400 hover:text-gray-600"
              onClick={() => {
                if (inputRef.current) {
                  inputRef.current.value = "";
                  fetchResults("");
                }
              }}
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
        </div>
        <KeywordsDisplay
          suggestions={suggestions}
          onKeywordClick={(keyword) => {
            if (inputRef.current) {
              inputRef.current.value = keyword;
              fetchResults(keyword);
            }
          }}
        />
      </div>
      <div className="flex-1 overflow-hidden">
        <PredictiveSearchResults />
      </div>
    </div>
  );
}

function PredictiveSearchResults() {
  const { t } = useTranslation();
  const { results, totalResults, searchTerm } = usePredictiveSearch();
  const [activeTab, setActiveTab] = useState("products");
  const params = useParams();

  if (!searchTerm.current) {
    return null;
  }

  if (!totalResults) {
    return (
      <div className="flex items-center justify-center px-5 py-8">
        <p className="text-sm text-gray-500">
          {t("search.noResultsFor")} <q>{searchTerm.current}</q>
        </p>
      </div>
    );
  }

  const products = results?.find(({ type }) => type === "products");
  const collections = results?.find(({ type }) => type === "collections");
  // The API answers with `pages` and `articles` as separate groups. The Pages
  // tab used to read the articles group, so a shop's actual pages were never
  // shown anywhere: a search matching only a page counted towards
  // `totalResults` — enough to get past the empty state above — and then found
  // no tab to live in, leaving the panel blank.
  const pages = results?.find(({ type }) => type === "pages");
  const articles = results?.find(({ type }) => type === "articles");

  const tabs = [
    {
      value: "products",
      label: t("search.tabProducts"),
      items: products?.items,
    },
    {
      value: "collections",
      label: t("search.tabCollections"),
      items: collections?.items,
    },
    { value: "pages", label: t("search.tabPages"), items: pages?.items },
    {
      value: "articles",
      label: t("search.tabArticles"),
      items: articles?.items,
    },
  ].filter((tab) => tab.items?.length > 0);

  const currentTab =
    tabs.find((tab) => tab.value === activeTab)?.value ?? tabs[0]?.value;

  return (
    // The whole panel is height-bound, so the tab strip keeps its size and the
    // results take the rest and scroll. `ScrollArea` puts `className` on its
    // viewport, so the sizing has to go on `rootClassName` or the scroll
    // container has no height to scroll within.
    <Tabs.Root
      value={currentTab}
      onValueChange={setActiveTab}
      className="flex h-full flex-col"
    >
      <Tabs.List className="flex shrink-0 gap-8 border-b border-line-subtle px-5">
        {tabs.map((tab) => (
          <Tabs.Trigger
            key={tab.value}
            value={tab.value}
            className={cn(
              "pb-3 text-sm font-medium transition-colors",
              currentTab === tab.value
                ? "shadow-[0_1px_0_var(--color-line)]"
                : "text-body-subtle/70 hover:text-body-subtle",
            )}
          >
            {tab.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>

      {/* The component's default scrollbar is a black track with a grey thumb,
          which is heavier than anything else in this panel. A bare track and a
          thumb on `--color-line` keeps it in the theme's palette. */}
      <ScrollArea
        rootClassName="min-h-0 flex-1"
        className="scroll-smooth"
        size="sm"
        type="scroll"
        scrollHideDelay={800}
        scrollbarClassName="bg-transparent transition-opacity duration-300"
        thumbClassName="rounded-full bg-line"
      >
        <Tabs.Content value="products" className="p-5">
          <div className="space-y-2.5">
            {products?.items?.map((item) => (
              <ProductResultItem key={item.id} item={item} />
            ))}
            {/* The design system's secondary button rather than a hand-rolled
                copy of one, which had drifted on text size, weight and
                padding. It hugs its label instead of filling the panel. */}
            <div className="mt-6">
              <Link
                to={`${params.locale ? `/${params.locale}` : ""}/search?q=${encodeURIComponent(searchTerm.current)}`}
                variant="secondary"
                // Shape and colour come from the variant, the hover does not.
                // The variant inverts — the fill goes dark and the label light
                // — and a panel that flips to a dark block under the cursor
                // reads as a different control. Dimming its own fill keeps it
                // the same button, and keeps it tied to whatever
                // `--btn-secondary-bg` the theme is set to; the result rows
                // above it answer the cursor the same way.
                className="tracking-[0.28px] transition-opacity hover:border-(--btn-secondary-bg) hover:bg-(--btn-secondary-bg) hover:text-(--btn-secondary-text) hover:opacity-90"
              >
                {t("search.seeAll")}
              </Link>
            </div>
          </div>
        </Tabs.Content>

        <Tabs.Content value="collections" className="px-5 py-4">
          <div className="space-y-4">
            {collections?.items?.map((item) => (
              <CollectionResultItem key={item.id} item={item} />
            ))}
          </div>
        </Tabs.Content>

        <Tabs.Content value="pages" className="p-5">
          {/* 4px here plus 6px of padding on each row keeps 16px between
              titles, now that the rows have padding for the hover highlight. */}
          <div className="space-y-1">
            {pages?.items?.map((item) => (
              <TitleResultItem key={item.id} item={item} />
            ))}
          </div>
        </Tabs.Content>

        <Tabs.Content value="articles" className="p-5">
          <div className="space-y-1">
            {articles?.items?.map((item) => (
              <TitleResultItem key={item.id} item={item} />
            ))}
          </div>
        </Tabs.Content>
      </ScrollArea>
    </Tabs.Root>
  );
}

function ProductResultItem({
  item,
}: {
  item: NormalizedPredictiveSearchResultItem;
}) {
  const { t } = useTranslation();
  if (item.__typename !== "Product") {
    return null;
  }

  return (
    <Link
      to={item.url}
      className="flex gap-4 rounded-lg transition-colors hover:bg-gray-50"
    >
      {item.image && (
        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-sm bg-line-subtle">
          <Image
            src={item.image.url}
            alt={item.image.altText || item.title}
            width={96}
            height={96}
            className="h-full w-full object-cover"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col justify-center gap-2">
        <h3 className="text-sm font-semibold">{item.title}</h3>
        {item.price && <p className="text-sm">${item.price.amount}</p>}
        {item.compareAtPrice && (
          <p className="text-xs text-gray-500 line-through">
            ${item.compareAtPrice.amount}
          </p>
        )}
        <p className="flex items-center gap-1 text-xs text-green-600">
          <span className="h-1.5 w-1.5 rounded-full bg-green-600" />
          {t("search.inStock")}
        </p>
      </div>
    </Link>
  );
}

function CollectionResultItem({
  item,
}: {
  item: NormalizedPredictiveSearchResultItem;
}) {
  const { t } = useTranslation();
  if (item.__typename !== "Collection") {
    return null;
  }

  return (
    <Link
      to={item.url}
      className="flex flex-col gap-3 transition-colors hover:bg-gray-50"
    >
      {item.image && (
        <div className="aspect-[16/9] w-full overflow-hidden rounded-lg bg-line-subtle">
          <Image
            src={item.image.url}
            alt={item.image.altText || item.title}
            width={400}
            height={225}
            className="h-full w-full object-cover"
          />
        </div>
      )}
      <h3 className="text-sm">{item.title}</h3>
    </Link>
  );
}

/**
 * A title that links somewhere — the row both the Pages and Articles tabs use.
 *
 * The two were never different to look at, and the tabs already say which kind
 * of result this is, so one component serves both. It accepts either type
 * rather than only `Article`, which is what kept pages from rendering.
 */
function TitleResultItem({
  item,
}: {
  item: NormalizedPredictiveSearchResultItem;
}) {
  if (item.__typename !== "Article" && item.__typename !== "Page") {
    return null;
  }

  return (
    // Highlights on hover like the product and collection results, rather than
    // the underline effect: that one paints below an inline box and never
    // surfaced reliably at this text size. The negative margin lets the
    // highlight breathe past the text while the text itself stays lined up
    // with the other tabs.
    <Link
      to={item.url}
      className="-mx-2 block rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-gray-50"
    >
      {item.title}
    </Link>
  );
}

function KeywordsDisplay({
  suggestions,
  onKeywordClick,
}: {
  suggestions: NormalizedPredictiveSearchResultItem[];
  onKeywordClick: (keyword: string) => void;
}) {
  const { popularSearchKeywords } = useThemeSettings();
  const popularKeywords: string[] =
    popularSearchKeywords
      ?.split(",")
      .map((k) => k.trim())
      .filter((k) => k.length > 0) || [];
  const keywords =
    suggestions.length > 0
      ? suggestions
      : popularKeywords.map((keyword) => ({
          title: keyword,
          styledTitle: keyword,
        }));
  let hasKeywords = keywords.length > 0;
  let railRef = useRef<HTMLDivElement>(null);
  let contentRef = useRef<HTMLDivElement>(null);
  let dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startScrollLeft: number;
    moved: boolean;
  } | null>(null);
  let suppressClickRef = useRef(false);
  let clickResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  let [dragging, setDragging] = useState(false);
  let [scrollPosition, setScrollPosition] = useState({
    left: 0,
    width: 0,
    viewport: 0,
  });
  let keywordList = keywords.map((item) => item.title).join("\u0000");

  // A mouse wheel reports movement on Y only, and this rail scrolls on X with
  // its scrollbar hidden — so on a desktop mouse there was no way to reach the
  // keywords past the edge. Trackpads already send `deltaX` and are left to
  // scroll it themselves. The listener is registered here rather than through
  // `onWheel` because React attaches wheel handlers passively, where
  // `preventDefault` is ignored.
  useEffect(() => {
    let rail = railRef.current;
    if (!(hasKeywords && rail)) {
      return;
    }
    function onWheel(event: WheelEvent) {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
        return;
      }
      let max = rail.scrollWidth - rail.clientWidth;
      let next = Math.min(Math.max(rail.scrollLeft + event.deltaY, 0), max);
      // Already at that end: leave the event alone so the page still scrolls.
      if (next === rail.scrollLeft) {
        return;
      }
      event.preventDefault();
      rail.scrollLeft = next;
    }
    rail.addEventListener("wheel", onWheel, { passive: false });
    return () => rail.removeEventListener("wheel", onWheel);
    // Keyed to whether the rail is on screen, not to the mount. With no
    // popular keywords configured there is nothing to render on the first
    // pass, so a mount-only effect found no rail and never looked again —
    // the suggestions that arrived a keystroke later scrolled nowhere.
  }, [hasKeywords]);

  useEffect(() => {
    let rail = railRef.current;
    let content = contentRef.current;
    if (!(hasKeywords && rail && content)) {
      return;
    }
    // New suggestions start at the beginning. The indicator follows native
    // scrolling, mouse dragging and changes to the drawer/content width.
    rail.scrollLeft = 0;
    function updateScrollPosition() {
      setScrollPosition({
        left: rail.scrollLeft,
        width: rail.scrollWidth,
        viewport: rail.clientWidth,
      });
    }
    let observer = new ResizeObserver(updateScrollPosition);
    observer.observe(rail);
    observer.observe(content);
    rail.addEventListener("scroll", updateScrollPosition, { passive: true });
    updateScrollPosition();
    return () => {
      observer.disconnect();
      rail.removeEventListener("scroll", updateScrollPosition);
    };
  }, [hasKeywords, keywordList]);

  useEffect(() => {
    return () => {
      if (clickResetTimerRef.current) {
        clearTimeout(clickResetTimerRef.current);
      }
    };
  }, []);

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    let rail = railRef.current;
    if (
      event.pointerType !== "mouse" ||
      event.button !== 0 ||
      !rail ||
      rail.scrollWidth <= rail.clientWidth
    ) {
      return;
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: rail.scrollLeft,
      moved: false,
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    let drag = dragRef.current;
    let rail = railRef.current;
    if (!drag || !rail || drag.pointerId !== event.pointerId) {
      return;
    }
    let distance = event.clientX - drag.startX;
    let verticalDistance = event.clientY - drag.startY;
    if (
      !drag.moved &&
      Math.abs(verticalDistance) > 4 &&
      Math.abs(verticalDistance) > Math.abs(distance)
    ) {
      dragRef.current = null;
      return;
    }
    if (
      !drag.moved &&
      Math.abs(distance) > 4 &&
      Math.abs(distance) >= Math.abs(verticalDistance)
    ) {
      drag.moved = true;
      rail.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    if (drag.moved) {
      event.preventDefault();
      rail.scrollLeft = drag.startScrollLeft - distance;
    }
  }

  function stopDragging(event: React.PointerEvent<HTMLDivElement>) {
    let drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag.moved) {
      suppressClickRef.current = true;
      clickResetTimerRef.current = setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    dragRef.current = null;
    setDragging(false);
  }

  let hasOverflow = scrollPosition.width > scrollPosition.viewport + 1;
  let thumbWidth = hasOverflow
    ? (scrollPosition.viewport / scrollPosition.width) * 100
    : 100;
  let thumbLeft = hasOverflow
    ? (scrollPosition.left / scrollPosition.width) * 100
    : 0;

  if (!hasKeywords) {
    return null;
  }

  return (
    // One row that scrolls sideways rather than wrapping: the suggestions grow
    // with whatever the shopper has typed, and a second line pushed the results
    // down the panel. `hidden-scroll` keeps the rail itself out of sight.
    <div className="mt-3">
      <div
        ref={railRef}
        className={cn(
          "hidden-scroll overflow-x-auto overflow-y-hidden select-none",
          hasOverflow && (dragging ? "cursor-grabbing" : "cursor-grab"),
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={(event) => {
          if (
            dragRef.current?.pointerId === event.pointerId &&
            !dragRef.current.moved
          ) {
            dragRef.current = null;
          }
        }}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
        onClickCapture={(event) => {
          if (suppressClickRef.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClickRef.current = false;
          }
        }}
      >
        <div ref={contentRef} className="flex w-max gap-4">
          {keywords.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => onKeywordClick(item.title)}
              className="shrink-0 whitespace-nowrap text-sm"
            >
              <RevealUnderline>
                <span
                  dangerouslySetInnerHTML={{
                    __html: item.styledTitle || item.title,
                  }}
                />
              </RevealUnderline>
            </button>
          ))}
        </div>
      </div>
      {hasOverflow && (
        <div aria-hidden="true" className="relative mt-2 h-0.5 bg-line-subtle">
          <div
            className="absolute top-0 h-full bg-line"
            style={{ width: `${thumbWidth}%`, left: `${thumbLeft}%` }}
          />
        </div>
      )}
    </div>
  );
}
