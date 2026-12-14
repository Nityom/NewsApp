import { v } from 'convex/values';

import { mutation, query } from './_generated/server';
import { requireAdmin } from './authUtils';
import { cleanData } from './helpers';
import { calendarShortCode } from '../admin-web/src/lib/calendarLinks';

export const get = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const calendar = await ctx.db
      .query('calendars')
      .withIndex('by_external_id', (q) => q.eq('id', id))
      .unique();
    return calendar?.data ?? null;
  },
});

export const getByCode = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const calendars = await ctx.db.query('calendars').collect();
    const matches = calendars.filter((calendar) => calendarShortCode(calendar.id) === code);
    return matches.length === 1 ? matches[0].data : null;
  },
});

export const upsert = mutation({
  args: { calendar: v.any() },
  handler: async (ctx, { calendar }) => {
    await requireAdmin(ctx);
    const data = cleanData(calendar);
    if (!data || typeof data.id !== 'string' || !data.id) {
      throw new Error('Calendar ID is required.');
    }

    const existing = await ctx.db
      .query('calendars')
      .withIndex('by_external_id', (q) => q.eq('id', data.id))
      .unique();
    if (existing) {
      if (Number(existing.data?.updatedAt ?? 0) > Number(data.updatedAt ?? 0)) {
        return existing.data;
      }
      await ctx.db.patch(existing._id, { data });
    } else {
      await ctx.db.insert('calendars', { id: data.id, data });
    }
    return data;
  },
});
