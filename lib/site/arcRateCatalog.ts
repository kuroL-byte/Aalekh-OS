import arcRateRaw from './arcRateData.json';
import {
  ARC_LOADING_CONSTANTS,
  calculateArcBuiltUpRate,
  matchBoqRowAgainstSchedule,
  parseMinBillableQty,
  roundArcRate,
  searchBoqCatalogSmart,
  type ArcBuildUpInput,
  type ArcBuildUpResult,
  type ArcResourceRate,
  type ArcRowMatch,
  type ArcScheduleItem,
  type SearchableCatalogEntry,
} from './arcCatalogPublic';

export interface ArcMeta {
  title: string;
  currency: string;
  baseDate: string;
  totalItems: number;
  totalResources: number;
}

export {
  ARC_LOADING_CONSTANTS,
  calculateArcBuiltUpRate,
  parseMinBillableQty,
  roundArcRate,
  searchBoqCatalogSmart,
};
export type {
  ArcBuildUpInput,
  ArcBuildUpResult,
  ArcResourceRate,
  ArcRowMatch,
  ArcScheduleItem,
  SearchableCatalogEntry,
};

const typedRaw = arcRateRaw as {
  meta: ArcMeta;
  items: ArcScheduleItem[];
  resources: ArcResourceRate[];
};

export const ARC_META: ArcMeta = typedRaw.meta;
export const ARC_SCHEDULE_ITEMS: ArcScheduleItem[] = typedRaw.items;
export const ARC_RESOURCE_RATES: ArcResourceRate[] = typedRaw.resources;

export function matchBoqRowToArcItem(
  row: { itemCode?: string; itemName?: string; specification?: string; unit?: string },
  arcItems: ArcScheduleItem[] = ARC_SCHEDULE_ITEMS,
): ArcRowMatch {
  return matchBoqRowAgainstSchedule(row, arcItems);
}

/**
 * Full priced ARC catalog entries (strictly for server / passkey-unlocked use).
 */
export function buildArcBoqCatalogEntries(): Array<
  SearchableCatalogEntry & {
    id: string;
    rate: number;
    arcRate: number;
    itemCode: string;
    brand: string;
    unit: string;
    specification: string;
    majorCategory: string;
    subSection: string;
    advanceWithWo: string;
    minBillableQty: string;
    buildUpRef: string;
    isArcItem: true;
  }
> {
  return ARC_SCHEDULE_ITEMS.map((item) => ({
    id: `arc-${item.itemCode.toLowerCase()}`,
    itemCode: item.itemCode,
    itemName: item.itemName,
    brand: item.brand,
    unit: item.unit,
    rate: item.arcRate,
    arcRate: item.arcRate,
    specification: item.specification,
    majorCategory: item.majorCategory,
    subSection: item.subSection,
    advanceWithWo: item.advanceWithWo,
    minBillableQty: item.minBillableQty,
    buildUpRef: item.buildUpRef,
    isArcItem: true as const,
  }));
}
