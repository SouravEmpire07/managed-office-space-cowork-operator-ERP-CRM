/**
 * Workspace light / dark preference. A UI preference and nothing else: a cookie the
 * workspace layout reads on the server (no flash) and the filter bar's toggle writes.
 */
export const THEME_COOKIE = 'bsft_op_theme';
export const THEME_MAX_AGE = 60 * 60 * 24 * 365;

export type Theme = 'light' | 'dark';

export const themeOf = (value: string | undefined): Theme => (value === 'dark' ? 'dark' : 'light');

/** The Workspace rail's open/shut preference: the same kind of cookie, read by the layout. */
export const RAIL_COOKIE = 'bsft_ws_rail';
export const RAIL_MAX_AGE = THEME_MAX_AGE;
