import type { CalendarMonth } from '../../types/calendar';

export const A4_W = 595;
export const A4_H = 842;

export function getCalendarSheetDimensions(month: CalendarMonth) {
  const hasRight = month.showRightBorder ?? (month.outerBorderWidth === undefined || month.outerBorderWidth > 0);
  const hasTop = month.showTopBorder ?? (month.outerBorderHeight === undefined || month.outerBorderHeight > 0);
  const hasBottom = month.showBottomBorder ?? (month.outerBorderHeight === undefined || month.outerBorderHeight > 0);
  const bRight = hasRight ? (month.outerBorderRight ?? month.outerBorderWidth ?? 160) : 0;
  const bTop = hasTop ? (month.outerBorderTop ?? month.outerBorderHeight ?? 80) : 0;
  const bBottom = hasBottom ? (month.outerBorderBottom ?? month.outerBorderHeight ?? 80) : 0;
  const outerAds = month.ads.filter(
    (ad) => ad.zone === 'outer' && ad.placementType !== 'left_column'
  );

  return {
    width: Math.max(A4_W + bRight, ...outerAds.map((ad) => Math.ceil(ad.x + ad.width))),
    height: Math.max(A4_H + bTop + bBottom, ...outerAds.map((ad) => Math.ceil(ad.y + ad.height))),
  };
}
