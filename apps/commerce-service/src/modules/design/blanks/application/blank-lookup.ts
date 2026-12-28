import { isUUID } from 'class-validator';
import type { BlankDesign, BlankDesigns } from './blank-designs.port';
import { designRefused } from './blank-errors';

/** A design of somebody else is "not found". */
export async function requireDesign(
  designs: BlankDesigns,
  customerId: string,
  designId: string,
): Promise<BlankDesign> {
  const found = isUUID(designId)
    ? await designs.find(customerId, designId.toLowerCase())
    : undefined;
  if (!found) throw designRefused('MISSING');
  return found;
}
