/*
 * Derivation helpers for the leaderboard's school (org) dropdown filter. Pure
 * and side-effect free so they can be unit-tested without a DOM. The board can
 * carry tens of thousands of rows across ~2k schools, so the option list is
 * built once per board load and narrowed client-side as the user types.
 */

/** One selectable school plus how many ranked players it has on the board. */
export interface SchoolOption {
  org: string
  count: number
}
