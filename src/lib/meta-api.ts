/**
 * Thin adapter over Meta's Graph API for WhatsApp Catalog. Hits real endpoints
 * when VITE_USE_REAL_META is true AND a token is present; otherwise the UI
 * continues to use seeded data.
 *
 * All calls are made from the browser with a Bearer header. For local dev
 * only — the token ships in the bundle. Never deploy a build with
 * VITE_USE_REAL_META=true.
 *
 * Catches worth knowing:
 *  - Meta returns product `price` as a formatted string ("₹1.00") on GET but
 *    accepts a number on POST where the unit is minor (paise for INR). We
 *    treat rupees as our canonical unit and multiply by 100 on write, divide
 *    by 100 on read.
 *  - Meta's product_sets create endpoint takes a `filter` JSON expression, not
 *    an explicit product list. For a manual set we emit the retailer_id
 *    is_any filter so the UI's "pick 30 items" still works.
 *  - Writes are fire-and-forget success/failure — Meta does not stream
 *    back the full created record in all cases, so the caller refetches.
 */

import type {
  AvailableCatalog,
  CatalogProduct,
  CatalogSet,
  ProductAvailability,
  ProductCondition,
  ProductVisibility,
} from "./catalog-seed";

const TOKEN =
  (import.meta.env.VITE_META_ACCESS_TOKEN as string | undefined) ?? "";
const BM_ID =
  (import.meta.env.VITE_META_BUSINESS_ID as string | undefined) ?? "";
const VERSION =
  (import.meta.env.VITE_META_API_VERSION as string | undefined) ?? "v23.0";
const REAL = import.meta.env.VITE_USE_REAL_META === "true";

/** True only when the flag is on AND the two required vars are present. The
 *  UI reads this once at render time and switches between seed and live. */
export function isRealMeta(): boolean {
  return REAL && !!TOKEN && !!BM_ID;
}

/** For the real-mode badge in the Catalog tab header. */
export const REAL_META_BUSINESS_ID = BM_ID;

const BASE = `https://graph.facebook.com/${VERSION}`;

/* ------------------------------------------------------------------ */
/* Low-level fetch                                                     */
/* ------------------------------------------------------------------ */

async function metaFetch(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
): Promise<unknown> {
  const url = path.startsWith("http") ? path : `${BASE}${path}`;
  const init: RequestInit = {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
  const res = await fetch(url, init);
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const err =
      (json as { error?: { message?: string } })?.error?.message ??
      text ??
      res.statusText;
    throw new Error(`Meta ${method} ${path} failed (${res.status}): ${err}`);
  }
  return json;
}

/* ------------------------------------------------------------------ */
/* Catalogs                                                            */
/* ------------------------------------------------------------------ */

type MetaCatalog = {
  id: string;
  name: string;
  product_count?: number;
  vertical?: string;
};

export async function fetchCatalogs(): Promise<AvailableCatalog[]> {
  const res = (await metaFetch(
    "GET",
    `/${BM_ID}/owned_product_catalogs?fields=id,name,product_count,vertical&limit=100`,
  )) as { data: MetaCatalog[] };
  return (res.data ?? []).map((c) => ({
    catalogId: c.id,
    catalogName: c.name,
    businessId: BM_ID,
    businessName: "One97 Communications",
    itemCount: c.product_count ?? 0,
    createdAt: new Date().toISOString(),
  }));
}

/* ------------------------------------------------------------------ */
/* Products (items)                                                    */
/* ------------------------------------------------------------------ */

type MetaProduct = {
  id: string;
  retailer_id?: string;
  name?: string;
  description?: string;
  brand?: string;
  price?: string; // formatted, e.g. "₹1.00"
  sale_price?: string;
  currency?: string;
  availability?: string;
  condition?: string;
  visibility?: string;
  image_url?: string;
  url?: string;
  gtin?: string;
  inventory?: number;
};

const PRODUCT_FIELDS =
  "id,retailer_id,name,description,brand,price,sale_price,currency,availability,condition,visibility,image_url,url,gtin,inventory";

/** Parse Meta's formatted price ("₹1.00", "$10.50") back to the integer
 *  rupees (or dollars) the UI expects. Strips any non-numeric glyph in
 *  front of the first digit, reads the decimal, drops the minor portion. */
function parseMetaPrice(s: string | undefined): number {
  if (!s) return 0;
  const m = s.match(/([0-9]+)(?:\.([0-9]+))?/);
  if (!m) return 0;
  return parseInt(m[1], 10);
}

/** Meta accepts `price` as minor units on write (paise for INR). */
function toMinorUnits(amount: number): number {
  return Math.round(amount * 100);
}

function fromMetaProduct(raw: MetaProduct): CatalogProduct {
  const currency =
    ((raw.currency ?? "INR").toUpperCase() as CatalogProduct["currency"]) ??
    "INR";
  return {
    id: raw.id,
    retailerId: raw.retailer_id ?? raw.id,
    name: raw.name ?? "(no name)",
    description: raw.description ?? "",
    brand: raw.brand ?? "",
    price: parseMetaPrice(raw.price),
    salePrice: raw.sale_price ? parseMetaPrice(raw.sale_price) : undefined,
    currency,
    availability: (raw.availability ?? "in stock") as ProductAvailability,
    condition: (raw.condition ?? "new") as ProductCondition,
    visibility: (raw.visibility ?? "published") as ProductVisibility,
    imageUrl: raw.image_url ?? "",
    url: raw.url ?? "",
    gtin: raw.gtin,
    inventory: raw.inventory ?? 0,
    setIds: [], // Meta doesn't surface set membership on a product; we leave empty
    updatedAt: new Date().toISOString(),
  };
}

function toMetaProductPayload(p: CatalogProduct): Record<string, unknown> {
  return {
    retailer_id: p.retailerId,
    name: p.name,
    description: p.description,
    brand: p.brand || undefined,
    price: toMinorUnits(p.price),
    ...(p.salePrice ? { sale_price: toMinorUnits(p.salePrice) } : {}),
    currency: p.currency,
    availability: p.availability,
    condition: p.condition,
    visibility: p.visibility,
    image_url: p.imageUrl,
    url: p.url,
    ...(p.gtin ? { gtin: p.gtin } : {}),
    inventory: p.inventory,
  };
}

export async function fetchCatalogProducts(
  catalogId: string,
): Promise<CatalogProduct[]> {
  const res = (await metaFetch(
    "GET",
    `/${catalogId}/products?fields=${PRODUCT_FIELDS}&limit=100`,
  )) as { data: MetaProduct[] };
  return (res.data ?? []).map(fromMetaProduct);
}

export async function createCatalogProduct(
  catalogId: string,
  p: CatalogProduct,
): Promise<{ id: string }> {
  const r = (await metaFetch(
    "POST",
    `/${catalogId}/products`,
    toMetaProductPayload(p),
  )) as { id: string };
  return { id: r.id };
}

export async function updateCatalogProduct(
  productId: string,
  p: CatalogProduct,
): Promise<void> {
  await metaFetch("POST", `/${productId}`, toMetaProductPayload(p));
}

export async function deleteCatalogProduct(productId: string): Promise<void> {
  await metaFetch("DELETE", `/${productId}`);
}

/* ------------------------------------------------------------------ */
/* Product sets                                                        */
/* ------------------------------------------------------------------ */

type MetaProductSet = {
  id: string;
  name: string;
  product_count?: number;
  filter?: string; // JSON string
};

function fromMetaSet(
  raw: MetaProductSet,
  productByRetailerId: Map<string, string>,
): CatalogSet {
  // Try to extract retailer_ids from a `retailer_id: {is_any: [...]}` filter.
  // Anything more complex (price ranges, dynamic sets) we leave empty.
  let productIds: string[] = [];
  if (raw.filter) {
    try {
      const f = JSON.parse(raw.filter) as {
        retailer_id?: { is_any?: string[] };
      };
      const ids = f.retailer_id?.is_any ?? [];
      productIds = ids
        .map((rid) => productByRetailerId.get(rid))
        .filter((x): x is string => !!x);
    } catch {
      /* non-JSON filter */
    }
  }
  return {
    id: raw.id,
    name: raw.name,
    description: "",
    coverImageUrl: "",
    productIds,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchCatalogSets(
  catalogId: string,
  products: CatalogProduct[],
): Promise<CatalogSet[]> {
  const res = (await metaFetch(
    "GET",
    `/${catalogId}/product_sets?fields=id,name,product_count,filter&limit=100`,
  )) as { data: MetaProductSet[] };
  const byRetailerId = new Map(products.map((p) => [p.retailerId, p.id]));
  return (res.data ?? []).map((s) => fromMetaSet(s, byRetailerId));
}

export async function createCatalogSet(
  catalogId: string,
  name: string,
  retailerIds: string[],
): Promise<{ id: string }> {
  const filter = JSON.stringify({
    retailer_id: { is_any: retailerIds },
  });
  const r = (await metaFetch("POST", `/${catalogId}/product_sets`, {
    name,
    filter,
  })) as { id: string };
  return { id: r.id };
}

/* ------------------------------------------------------------------ */
/* Flow Forms — preview links                                          */
/* ------------------------------------------------------------------ */

/** Graph's shape for `GET /{FLOW-ID}?fields=preview`. */
type MetaFlowPreview = {
  preview?: { preview_url?: string; expires_at?: string };
  id?: string;
};

export type FlowPreviewLink = {
  url: string;
  /** ISO timestamp. Meta expires preview links after 30 days. */
  expiresAt: string | null;
};

/**
 * Fetch a shareable preview link for a Flow.
 *
 * Meta renders the Flow itself at this URL and explicitly supports embedding it
 * in another application, which is the only way to get a faithful — and, with
 * `interactive`, actually runnable — preview outside WhatsApp. The link is
 * public but unguessable, and expires after 30 days; `invalidate` mints a fresh
 * one and kills the old.
 *
 * Only callable in real-Meta mode: there is no seed fallback because a preview
 * URL is a live Meta artifact, not data we can mock.
 */
export async function fetchFlowPreview(
  flowId: string,
  opts?: { invalidate?: boolean },
): Promise<FlowPreviewLink> {
  const q = opts?.invalidate ? "&invalidate=true" : "";
  const json = (await metaFetch(
    "GET",
    `/${flowId}?fields=preview${q}`,
  )) as MetaFlowPreview;
  const url = json?.preview?.preview_url;
  if (!url) throw new Error("Meta returned no preview URL for this Flow.");
  return { url, expiresAt: json.preview?.expires_at ?? null };
}

/**
 * Decorate a preview URL with the options Meta's own Flow Builder exposes.
 *  - `interactive` turns the static render into a runnable preview.
 *  - `debug` adds Meta's actions panel (navigation + endpoint payloads).
 *  - `flow_action` / `flow_action_payload` seed the first screen, mirroring
 *    what a template's FLOW button would send.
 * `phone_number` and `flow_token` are deliberately omitted — both are only
 * required for endpoint-powered Flows, which this mirror does not support.
 */
export function flowPreviewUrl(
  base: string,
  opts?: {
    interactive?: boolean;
    debug?: boolean;
    screen?: string;
    data?: Record<string, unknown>;
  },
): string {
  const u = new URL(base);
  if (opts?.interactive) u.searchParams.set("interactive", "true");
  if (opts?.debug) u.searchParams.set("debug", "true");
  if (opts?.screen) {
    u.searchParams.set("flow_action", "navigate");
    u.searchParams.set(
      "flow_action_payload",
      // Meta documents this as encodeURIComponent-escaped, but searchParams
      // escapes on serialize — encoding here too yields %257B and Meta reads a
      // corrupt payload. Pass raw JSON and let the URL do the one escape.
      JSON.stringify({ screen: opts.screen, data: opts.data ?? {} }),
    );
  }
  return u.toString();
}
