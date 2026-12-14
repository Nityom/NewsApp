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
const MAX_IMAGE_BYTES = 9 * 1024 * 1024;

async function authenticateCalendarAdmin(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in before syncing calendars.');
  calendarConvex.setAuth(await user.getIdToken());
}

async function prepareCalendarImage(url: string): Promise<Blob | string> {
  if (!url.startsWith('data:image/') && !url.startsWith('blob:')) return url;

  const source = await (await fetch(url)).blob();
  if (source.size <= MAX_IMAGE_BYTES) return source;

  const bitmap = await createImageBitmap(source);
  try {
    let scale = Math.min(1, 3200 / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 5; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not prepare the calendar image for upload.');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const compressed = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', Math.max(0.55, 0.86 - attempt * 0.08))
      );
      if (compressed && compressed.size <= MAX_IMAGE_BYTES) return compressed;
      scale *= 0.75;
    }
    throw new Error('Calendar image is too large even after compression.');
  } finally {
    bitmap.close();
  }
}

async function getHostedImage(url: string, folder: string): Promise<string> {
  if (!isLocalOrBase64Image(url)) return url;

  let uploaded = imageUploadCache.get(url);
  if (!uploaded) {
    uploaded = prepareCalendarImage(url).then((image) => uploadImage(image, folder));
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
