import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isMemoryLayoutJson } from '@app/contracts';

export const MEMORY_LAYOUT_INVALID = 'MEMORY_LAYOUT_INVALID';

export interface MemoryLayoutJsonOptions {
  /** Accept '' as "no layout" (content items, kept for clients that already send it). */
  readonly allowEmpty?: boolean;
}

/**
 * T10: layoutJson must be a JSON object string of at most 8 KB (UTF-8). Experience checks it
 * again before writing; both answer 400 MEMORY_LAYOUT_INVALID.
 */
export function IsMemoryLayoutJson(
  options: MemoryLayoutJsonOptions = {},
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isMemoryLayoutJson',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: MEMORY_LAYOUT_INVALID, ...validationOptions },
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') return false;
          if (value === '') return options.allowEmpty === true;
          return isMemoryLayoutJson(value);
        },
      },
    });
  };
}
