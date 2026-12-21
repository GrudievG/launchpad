const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * "Nov 28, 2026" (post and comment dates). UTC, so server and client agree
 * and cached markup doesn't depend on the viewer's clock.
 */
export const formatDate = (d: Date | string): string =>
  dateFormat.format(new Date(d));

/** For `<time dateTime>`. */
export const isoDate = (d: Date | string): string => new Date(d).toISOString();
