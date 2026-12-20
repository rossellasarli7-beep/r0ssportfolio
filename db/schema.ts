import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const presentations = pgTable('presentations', {
  id: text().primaryKey(),
  content: text().notNull(),
});

// One row per portfolio slot (slot 0 = first photo on page 1).
export const photos = pgTable('photos', {
  slot: integer().primaryKey(),
  imageKey: text('image_key'),
  caption: text(),
  camera: text({ enum: ['kodak-ultra-f9', 'iphone-15', 'canon-eos-2000d'] }),
  film: text(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const portfolioSettings = pgTable('portfolio_settings', {
  id: text().primaryKey(),
  pages: integer().notNull(),
});

export const pageNotes = pgTable('page_notes', {
  page: integer().primaryKey(),
  place: text().notNull(),
  date: text().notNull(),
  memory: text().notNull(),
});
