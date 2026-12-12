import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalendarMonth } from '../src/types/calendar.ts';
import { removeCalendarAd, updateCalendarAdContent, updateMonthAdPlacement } from '../src/components/calendar/calendarAdPlacement.ts';

test('linked date ads keep separate placement across months', () => {
  const dateAd = {
    id: 'shared_date_0', sharedId: 'shared_date', zone: 'inner' as const,
    placementType: 'empty_cell' as const, imageUrl: 'sponsor.png',
    x: 75, y: 220, width: 115, height: 90,
  };
  const months: CalendarMonth[] = [0, 1].map((monthIndex) => ({
    id: `month_${monthIndex}`, monthIndex,
    monthName: monthIndex === 0 ? 'January' : 'February',
    backgroundImageUrl: '',
    ads: [{ ...dateAd, id: `shared_date_${monthIndex}` }],
  }));

  months[0] = updateMonthAdPlacement(months[0], 'shared_date_0', {
    x: 10, y: 10, width: 200, height: 100,
  });
  months[1] = updateMonthAdPlacement(months[1], 'shared_date_1', {
    x: 300, y: 250, width: 120, height: 80,
  });

  const withNewArtwork = updateCalendarAdContent(months, 1, 'shared_date_1', (ad) => ({
    ...ad, imageUrl: 'new-sponsor.png', x: 999, y: 999, width: 999, height: 999,
  }));
  const saved = JSON.parse(JSON.stringify(withNewArtwork)) as CalendarMonth[];
  assert.deepEqual(saved[0].ads[0], {
    ...dateAd, imageUrl: 'new-sponsor.png', x: 10, y: 10, width: 200, height: 100,
  });
  assert.deepEqual(saved[1].ads[0], {
    ...dateAd, imageUrl: 'new-sponsor.png', id: 'shared_date_1', x: 300, y: 250, width: 120, height: 80,
  });
});

test('moving and deleting a date ad leaves every other month and ad order intact', () => {
  const months: CalendarMonth[] = Array.from({ length: 12 }, (_, monthIndex) => ({
    id: `month_${monthIndex}`, monthIndex, monthName: String(monthIndex),
    backgroundImageUrl: '',
    ads: ['first', 'second'].map((name, position) => ({
      id: `${name}_${monthIndex}`, sharedId: name,
      zone: 'inner' as const, placementType: 'empty_cell' as const,
      imageUrl: `${name}.png`, x: position * 100, y: monthIndex * 20,
      width: 80, height: 60,
    })),
  }));

  const moved = months.map((month, index) => index === 8
    ? updateMonthAdPlacement(month, 'second_8', { x: 420, y: 330, width: 100, height: 70 })
    : month);
  const afterDelete = removeCalendarAd(moved, 8, 'first_8');

  assert.deepEqual(afterDelete[8].ads.map((ad) => ad.id), ['second_8']);
  assert.deepEqual(afterDelete[8].ads[0], {
    ...months[8].ads[1], x: 420, y: 330, width: 100, height: 70,
  });
  for (let index = 0; index < 12; index += 1) {
    if (index !== 8) assert.strictEqual(afterDelete[index], months[index]);
  }
});
