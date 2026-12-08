import { CaretDownIcon, CheckCircleIcon } from "@phosphor-icons/react";
import * as Popover from "@radix-ui/react-popover";
import ReactCountryFlag from "react-country-flag";
import { useLocation } from "react-router";
import { useAvailableLocales, useSelectedLocale } from "~/hooks/use-locale";
import type { I18nLocale } from "~/types/locale";
import { CART_BUYER_IDENTITY_PATH } from "~/utils/cart";
import { cn } from "~/utils/cn";
import { localeCode, switchLocalePath } from "~/utils/locale";

export function CountrySelector({
  inputClassName,
  wrapperClassName,
  enableFlag = true,
  mode = "country",
}: {
  inputClassName?: string;
  wrapperClassName?: string;
  enableFlag?: boolean;
  mode?: "country" | "language";
}) {
  const selectedLocale = useSelectedLocale();
  const availableLocales = useAvailableLocales();
  const { pathname, search, hash } = useLocation();

  // One dropdown per axis. Picking a country keeps the current language where
  // that pair exists, and picking a language keeps the current country, so
  // neither choice silently undoes the other.
  const localeOptions = uniqueBy(
    availableLocales,
    mode === "language" ? "language" : "country",
  ).flatMap((value) => {
    const keepsOtherAxis = availableLocales.find((candidate) =>
      mode === "language"
        ? candidate.language === value &&
          candidate.country === selectedLocale.country
        : candidate.country === value &&
          candidate.language === selectedLocale.language,
    );
    const anyMatch = availableLocales.find((candidate) =>
      mode === "language"
        ? candidate.language === value
        : candidate.country === value,
    );
    const match = keepsOtherAxis ?? anyMatch;
    return match ? [match] : [];
  });

  // A language change is a navigation only: the market, the prices and the
  // cart stay as they are. A country change is a cart mutation as well, as the
  // buyer's country drives pricing, so it reaches the cart before the
  // redirect: the theme's buyer-identity endpoint moves the cart, then
  // redirects to the page in the new locale. It is a Hydrogen route handler
  // rather than a React Router route, so this is a native form post, and the
  // new locale loads as a full page.
  function handleLocaleChange({
    redirectTo,
    countryCode,
  }: {
    redirectTo: string;
    countryCode: string;
  }) {
    if (mode === "language") {
      window.location.assign(redirectTo);
      return;
    }
    const form = document.createElement("form");
    form.method = "post";
    form.action = CART_BUYER_IDENTITY_PATH;
    for (const [name, value] of Object.entries({ countryCode, redirectTo })) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.append(input);
    }
    document.body.append(form);
    form.submit();
  }

  if (localeOptions.length < 2) {
    return null;
  }

  const selectedLabel =
    mode === "language"
      ? selectedLocale.languageName || selectedLocale.language
      : countryLabel(selectedLocale);

  return (
    <div className={cn("grid w-fit gap-4", wrapperClassName)}>
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={mode === "language" ? "Language" : "Country"}
            className={cn(
              "flex h-[33px] cursor-pointer items-center gap-2 py-3 text-base leading-none tracking-[0.28px] outline-hidden",
              inputClassName,
            )}
          >
            <span className="whitespace-nowrap">{selectedLabel}</span>
            <CaretDownIcon className="h-4 w-4" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          {/* Radix centres the panel on its trigger by default. The panel is
              320px against a trigger barely a third of that, so centring hung
              it off the left of the viewport and collision handling then shoved
              it flush against the edge. Aligning to the start lines its left
              edge up with the trigger, which is what the design shows. */}
          <Popover.Content align="start" collisionPadding={16}>
            {/* Language names are short: the panel fits them rather than the
                320px a country label needs. */}
            <div
              className={cn(
                "my-2 max-h-40 overflow-auto rounded-2xl bg-neutral-800 py-2",
                mode === "language" ? "w-max min-w-52" : "w-80",
              )}
            >
              {localeOptions.map((locale) => {
                const isSelected =
                  mode === "language"
                    ? locale.language === selectedLocale.language
                    : locale.country === selectedLocale.country;

                return (
                  <Popover.Close
                    key={localeCode(locale)}
                    type="button"
                    aria-label={locale.label}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() =>
                      handleLocaleChange({
                        redirectTo: switchLocalePath({
                          pathname,
                          search,
                          hash,
                          locale,
                        }),
                        countryCode: locale.country,
                      })
                    }
                    className="flex w-full cursor-pointer items-center gap-2 bg-neutral-800 p-2 px-4 py-2 text-left text-sm text-white transition hover:bg-neutral-600"
                  >
                    {enableFlag && mode === "country" ? (
                      <ReactCountryFlag
                        svg
                        countryCode={locale.country}
                        style={{ width: "24px", height: "14px" }}
                      />
                    ) : null}
                    <span>
                      {mode === "language"
                        ? locale.languageName || locale.language
                        : countryLabel(locale)}
                    </span>
                    {isSelected ? (
                      <span className="ml-auto">
                        <CheckCircleIcon className="h-5 w-5" />
                      </span>
                    ) : null}
                  </Popover.Close>
                );
              })}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

function uniqueBy(locales: I18nLocale[], key: "language" | "country") {
  return Array.from(new Set(locales.map((locale) => locale[key])));
}

function countryLabel(locale: I18nLocale) {
  return `${locale.countryName || locale.country} · ${locale.currency}`;
}
