import type { BlankGeneration } from '../domain/blank-generation';
import type { ShapeTalk } from '../domain/shape-talk';

export const SHAPE_TALKS = Symbol('SHAPE_TALKS');
export const BLANK_GENERATIONS = Symbol('BLANK_GENERATIONS');

/** Kept for 7 days after the last message. */
export interface ShapeTalks {
  find(designId: string): Promise<ShapeTalk | undefined>;
  /** False, with nothing saved, when the talk is no longer the one that was read. */
  save(
    designId: string,
    talk: Omit<ShapeTalk, 'rev'>,
    readRev: string | undefined,
  ): Promise<boolean>;
}

/** The last attempt of each design, kept for 7 days, and how many a customer started today. */
export interface BlankGenerations {
  find(designId: string): Promise<BlankGeneration | undefined>;
  startedOn(customerId: string, day: string): Promise<number>;
  /**
   * Counts it for the day and saves it, both or nothing. Gives back the stored attempt instead when
   * one is running, or when the last one is no longer the one that was read.
   */
  start(
    attempt: Omit<BlankGeneration, 'rev'>,
    readRev: string | undefined,
    dailyLimit: number,
  ): Promise<BlankGeneration | 'DAILY_LIMIT'>;
  /**
   * Undefined, with nothing saved, when somebody else changed it first. `giveBack`: with it the day
   * counts one less, so an attempt is given back at most once.
   */
  save(
    attempt: BlankGeneration,
    options?: { readonly giveBack: boolean },
  ): Promise<BlankGeneration | undefined>;
}
