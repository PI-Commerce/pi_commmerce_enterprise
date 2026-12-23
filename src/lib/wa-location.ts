/**
 * WhatsApp locations, shared by template headers, broadcasts, journeys, the
 * conversation builder and the inbox.
 *
 * Meta uses the same four strings for a template's location header and for a
 * free-form location message. A free-form message only needs the coordinates.
 * For template headers Meta doesn't say which fields are required, so we ask
 * for all four, matching the example in its docs.
 */

export type WaLocation = {
  latitude: string;
  longitude: string;
  name: string;
  address: string;
};
export type WaLocationKey = keyof WaLocation;

/** `column` is the audience CSV header. Name and address are prefixed because
 *  audience files often already have a customer `name` / `address` column. */
export const LOCATION_FIELDS: {
  key: WaLocationKey;
  label: string;
  placeholder: string;
  column: string;
}[] = [
  {
    key: "latitude",
    label: "Latitude",
    placeholder: "e.g. 12.9716",
    column: "latitude",
  },
  {
    key: "longitude",
    label: "Longitude",
    placeholder: "e.g. 77.5946",
    column: "longitude",
  },
  {
    key: "name",
    label: "Place name",
    placeholder: "e.g. ACME Store, MG Road",
    column: "location_name",
  },
  {
    key: "address",
    label: "Address",
    placeholder: "e.g. 12 MG Road, Bengaluru 560001",
    column: "location_address",
  },
];

export const LOCATION_COLUMNS = LOCATION_FIELDS.map((f) => f.column);

export const EMPTY_LOCATION: WaLocation = {
  latitude: "",
  longitude: "",
  name: "",
  address: "",
};

/** Used wherever a preview or a code sample needs a realistic place. */
export const SAMPLE_LOCATION: WaLocation = {
  latitude: "12.9758",
  longitude: "77.6045",
  name: "ACME Store, MG Road",
  address: "12 MG Road, Bengaluru 560001",
};

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

/** Why a fixed value can't be sent, or null when it's fine. */
export function locationFieldError(
  key: WaLocationKey,
  value?: string,
): string | null {
  const v = value?.trim() ?? "";
  if (!v) {
    if (key === "name") return "Enter a place name.";
    return key === "address" ? "Enter an address." : `Enter a ${key}.`;
  }
  if (key === "name" || key === "address") return null;
  const label = key === "latitude" ? "Latitude" : "Longitude";
  if (!DECIMAL_RE.test(v))
    return `${label} must be a decimal number, like ${SAMPLE_LOCATION[key]}.`;
  const max = key === "latitude" ? 90 : 180;
  if (Math.abs(Number(v)) > max)
    return `${label} must be between -${max} and ${max}.`;
  return null;
}

/** True when all four fields hold values that can be sent. */
export function isCompleteLocation(loc: WaLocation): boolean {
  return LOCATION_FIELDS.every((f) => !locationFieldError(f.key, loc[f.key]));
}

export function trimLocation(loc: WaLocation): WaLocation {
  return {
    latitude: loc.latitude.trim(),
    longitude: loc.longitude.trim(),
    name: loc.name.trim(),
    address: loc.address.trim(),
  };
}

/** Google Maps link, or null when the coordinates aren't usable numbers. */
export function mapsUrl(loc: Partial<WaLocation>): string | null {
  if (
    locationFieldError("latitude", loc.latitude) ||
    locationFieldError("longitude", loc.longitude)
  )
    return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${loc.latitude!.trim()},${loc.longitude!.trim()}`)}`;
}
