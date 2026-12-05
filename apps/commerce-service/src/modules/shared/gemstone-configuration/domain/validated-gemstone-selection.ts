export type ValidatedGemstoneSelection = {
  readonly slotId: string;
  readonly optionId: string;
} & (
  | { readonly certifiedGemstoneId?: undefined }
  | {
      readonly certifiedGemstoneId: string;
      readonly priceVersionId: string;
      readonly certifiedPrice: number;
    }
);
