declare module 'mammoth' {
  interface ConvertResult {
    value: string;
    messages: { type: string; message: string }[];
  }
  interface Input {
    arrayBuffer?: ArrayBuffer;
    buffer?: Uint8Array;
  }
  const mammoth: {
    convertToHtml(input: Input, options?: Record<string, unknown>): Promise<ConvertResult>;
    extractRawText(input: Input): Promise<ConvertResult>;
  };
  export default mammoth;
}
