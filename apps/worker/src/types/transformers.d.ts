declare module '@huggingface/transformers' {
  export interface FeatureExtractionOutput {
    tolist(): number[][];
  }

  export interface FeatureExtractionOptions {
    pooling?: 'none' | 'mean' | 'cls';
    normalize?: boolean;
  }

  export type FeatureExtractionPipeline = (
    inputs: string[],
    options?: FeatureExtractionOptions,
  ) => Promise<FeatureExtractionOutput>;

  export function pipeline(
    task: 'feature-extraction',
    model: string,
  ): Promise<FeatureExtractionPipeline>;
}
