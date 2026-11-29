import { MangaRequestError } from "../errors";
import { MANGA_PLUS_LANGUAGES } from "../sources";
import type { MangaItem } from "../types";
import { safeUrl } from "./normalize";
import { optionalAuthors, uniqueSearchItems } from "./search-utils";

type Field = { wire: number; value: bigint | Uint8Array };
type Message = Map<number, Field[]>;
/** Verified subset of the current official generated Protobuf schema. Unknown fields are skipped. */
function message(bytes: Uint8Array): Message {
  if (bytes.length > (2 << 20)) throw new Error("Invalid protobuf size");
  let offset = 0, fields = 0;
  const result: Message = new Map();
  const varint = () => {
    let value = BigInt(0);
    for (let index = 0; index < 10; index++) {
      if (offset >= bytes.length) throw new Error("Truncated varint");
      const byte = bytes[offset++];
      if (index === 9 && byte > 1) throw new Error("Varint overflow");
      value |= BigInt(byte & 127) << BigInt(index * 7);
      if (!(byte & 128)) return value;
    }
    throw new Error("Invalid varint");
  };
  while (offset < bytes.length) {
    if (++fields > 50_000) throw new Error("Too many protobuf fields");
    const key = varint();
    if (key > BigInt(0xffffffff) || key < BigInt(8)) throw new Error("Invalid field tag");
    const number = Number(key >> BigInt(3)), wire = Number(key & BigInt(7));
    let value: Field["value"];
    if (wire === 0) value = varint();
    else {
      const length = wire === 2 ? Number(varint()) : wire === 1 ? 8 : wire === 5 ? 4 : NaN;
      if (!Number.isSafeInteger(length) || length < 0 || length > bytes.length - offset) throw new Error("Invalid field length");
      value = bytes.subarray(offset, offset + length); offset += length;
    }
    const values = result.get(number) ?? []; values.push({ wire, value }); result.set(number, values);
  }
  return result;
}
const one = (data: Message, field: number): Field | undefined => {
  const values = data.get(field);
  if (values && values.length !== 1) throw new Error("Repeated singular field");
  return values?.[0];
};
const bytesValue = (field: Field): Uint8Array => {
  if (field.wire !== 2 || !(field.value instanceof Uint8Array)) throw new Error("Wrong wire type");
  return field.value;
};
const nested = (data: Message, number: number): Message | undefined => { const field = one(data, number); return field ? message(bytesValue(field)) : undefined; };
const repeated = (data: Message, number: number): Message[] => (data.get(number) ?? []).map(field => message(bytesValue(field)));
const uint = (data: Message, number: number): number => {
  const field = one(data, number);
  if (!field) return 0;
  if (field.wire !== 0 || typeof field.value !== "bigint" || field.value > BigInt(0xffffffff)) throw new Error("Invalid uint32");
  return Number(field.value);
};
const string = (data: Message, number: number): string => {
  const field = one(data, number);
  return field ? new TextDecoder("utf-8", { fatal: true }).decode(bytesValue(field)) : "";
};

/** Response.success.searchView.allTitlesGroup is the catalog; promotional contents are excluded. */
export function parseMangaPlusIndex(bytes: Uint8Array, language: "en" | "fr" | "ru"): MangaItem[] {
  try {
    const response = message(bytes), success = nested(response, 1), error = nested(response, 2);
    if (success && error) throw new Error("Invalid response oneof");
    if (error) {
      const action = uint(error, 1);
      throw new MangaRequestError("mangaplus", "search", action === 3 ? "GEOIP_BLOCKING" : action === 2 ? "MAINTENANCE" : action === 1 ? "UPSTREAM_UNAUTHORIZED" : "UPSTREAM_ERROR", { httpStatus: 200 });
    }
    if (!success) throw new Error("Missing response branch");
    const searchView = nested(success, 35);
    if (!searchView) throw new Error("Missing search view");
    const items: MangaItem[] = [];
    for (const group of repeated(searchView, 3)) for (const title of repeated(group, 2)) {
      // ENGLISH=0 is also the Protobuf default when field 7 is omitted.
      const actualLanguage = uint(title, 7);
      if (actualLanguage !== MANGA_PLUS_LANGUAGES[language].value) continue;
      const titleId = uint(title, 1), name = string(title, 2).trim();
      if (!titleId || !name) throw new Error("Invalid title");
      const itemId = String(titleId), cover = safeUrl(string(title, 4), "https://mangaplus.shueisha.co.jp");
      items.push({ providerId: "mangaplus", contentLanguage: language, itemId, sourceId: itemId, title: name, sourceUrl: `https://mangaplus.shueisha.co.jp/titles/${itemId}`, ...(cover ? { coverUrl: cover } : {}), ...optionalAuthors(string(title, 3)) });
    }
    return uniqueSearchItems(items);
  } catch (error) {
    if (error instanceof MangaRequestError) throw error;
    throw new MangaRequestError("mangaplus", "search", "PARSE_FAILED");
  }
}
