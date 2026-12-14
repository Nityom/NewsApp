import { ConvexHttpClient } from 'convex/browser';

import type { CalendarProject } from '../types/calendar';
import { api } from './api';
import { saveCalendar } from './calendarStorage';
import { auth } from './firebase';
import { isLocalOrBase64Image, uploadImage } from './upload';

const calendarConvex = new ConvexHttpClient(
  import.meta.env.VITE_CALENDAR_CONVEX_URL ?? 'https://pastel-gnu-46.convex.cloud',
);
const imageUploadCache = new Map<string, Promise<string>>();
const syncQueues = new Map<string, Promise<CalendarProject>>();

async function authenticateCalendarAdmin(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in before syncing calendars.');
  calendarConvex.setAuth(await user.getIdToken());
}

async function getHostedImage(url: string, folder: string): Promise<string> {
  if (!isLocalOrBase64Image(url)) return url;

  let uploaded = imageUploadCache.get(url);
  if (!uploaded) {
    uploaded = uploadImage(url, folder);
    imageUploadCache.set(url, uploaded);
  }

  try {
    return await uploaded;
  } catch (error) {
    imageUploadCache.delete(url);
    throw error;
  }
}

async function uploadCalendarImages(calendar: CalendarProject): Promise<CalendarProject> {
  const months = await Promise.all(calendar.months.map(async (month) => ({
    ...month,
    backgroundImageUrl: await getHostedImage(
      month.backgroundImageUrl,
      `education-news/calendars/${calendar.id}/backgrounds`
    ),
    ads: await Promise.all(month.ads.map(async (ad) => ({
      ...ad,
      imageUrl: await getHostedImage(
        ad.imageUrl,
        `education-news/calendars/${calendar.id}/ads`
      ),
      ...(ad.images
        ? {
            images: await Promise.all(ad.images.map((image) =>
              getHostedImage(image, `education-news/calendars/${calendar.id}/ads`)
            )),
          }
        : {}),
    }))),
  })));

  return { ...calendar, months };
}

async function syncCalendar(calendar: CalendarProject): Promise<CalendarProject> {
  await authenticateCalendarAdmin();
  const remoteCalendar = await calendarConvex.query(api.calendars.get, { id: calendar.id });
  if (remoteCalendar && remoteCalendar.updatedAt >= calendar.updatedAt) {
    await saveCalendar(remoteCalendar);
    return remoteCalendar;
  }

  const publishedCalendar = await uploadCalendarImages(calendar);
  const storedCalendar = await calendarConvex.mutation(api.calendars.upsert, {
    calendar: publishedCalendar,
  });
  if (storedCalendar.updatedAt > calendar.updatedAt) {
    await saveCalendar(storedCalendar);
  }
  return storedCalendar;
}

export function syncCalendarWithCloud(calendar: CalendarProject): Promise<CalendarProject> {
  const previous = syncQueues.get(calendar.id) ?? Promise.resolve(calendar);
  const current = previous
    .catch(() => calendar)
    .then(() => syncCalendar(calendar));
  syncQueues.set(calendar.id, current);
  return current.finally(() => {
    if (syncQueues.get(calendar.id) === current) syncQueues.delete(calendar.id);
  });
}

export function getPublishedCalendar(id: string): Promise<CalendarProject | null> {
  return calendarConvex.query(api.calendars.get, { id });
}

export function getPublishedCalendarByCode(code: string): Promise<CalendarProject | null> {
  return calendarConvex.query(api.calendars.getByCode, { code });
}
