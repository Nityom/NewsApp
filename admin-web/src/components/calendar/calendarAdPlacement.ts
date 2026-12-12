import type { CalendarAdElement, CalendarMonth } from '../../types/calendar';

type AdCoordinates = { x: number; y: number; width: number; height: number };

/** Moving an ad on one page must never reposition its copies on other months. */
export function updateMonthAdPlacement(month: CalendarMonth, adId: string, coords: AdCoordinates): CalendarMonth {
  return {
    ...month,
    ads: month.ads.map((ad) => ad.id === adId ? { ...ad, ...coords } : ad),
  };
}

/** Linked date-cell ads share artwork and settings, with geometry owned by each month. */
export function updateCalendarAdContent(
  months: CalendarMonth[],
  activeMonthIndex: number,
  adId: string,
  updater: (ad: CalendarAdElement) => CalendarAdElement,
): CalendarMonth[] {
  const targetAd = months[activeMonthIndex]?.ads.find((ad) => ad.id === adId);
  if (!targetAd) return months;

  return months.map((month, index) => ({
    ...month,
    ads: month.ads.map((ad) => {
      const matches = targetAd.sharedId
        ? ad.zone === targetAd.zone && ad.sharedId === targetAd.sharedId
        : index === activeMonthIndex && ad.id === adId;
      if (!matches) return ad;

      const updated = updater(ad);
      return targetAd.sharedId && targetAd.placementType === 'empty_cell'
        ? { ...updated, x: ad.x, y: ad.y, width: ad.width, height: ad.height }
        : updated;
    }),
  }));
}

/** Removing an ad from the calendar page affects only the selected month. */
export function removeCalendarAd(months: CalendarMonth[], activeMonthIndex: number, adId: string): CalendarMonth[] {
  const targetAd = months[activeMonthIndex]?.ads.find((ad) => ad.id === adId);
  if (!targetAd) return months;

  const sharedOuterAd = targetAd.zone === 'outer' && Boolean(targetAd.sharedId);
  return months.map((month, index) => {
    if (!sharedOuterAd && index !== activeMonthIndex) return month;
    return {
      ...month,
      ads: month.ads.filter((ad) => sharedOuterAd
        ? !(ad.zone === 'outer' && ad.sharedId === targetAd.sharedId)
        : ad.id !== adId),
    };
  });
}
