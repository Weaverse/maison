/**
 * Local port of classic hydrogen-react's `parseGid` (removed in Hydrogen
 * 2026.10): the parts of a Shopify global ID such as
 * `gid://shopify/Order/123?key=abc`.
 */
export function parseGid(gid: string | undefined | null) {
  const empty = {
    id: "",
    resource: null as string | null,
    resourceId: null as string | null,
    search: "",
    searchParams: new URLSearchParams(),
    hash: "",
  };
  if (typeof gid !== "string") {
    return empty;
  }
  try {
    const { search, searchParams, pathname, hash } = new URL(gid);
    const parts = pathname.split("/");
    const resourceId = parts.at(-1);
    const resource = parts.at(-2);
    if (!(resourceId && resource)) {
      return empty;
    }
    return {
      id: `${resourceId}${search}${hash}`,
      resource,
      resourceId,
      search,
      searchParams,
      hash,
    };
  } catch {
    return empty;
  }
}
