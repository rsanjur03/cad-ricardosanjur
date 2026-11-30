/**
 * Minimal Cloudflare Pages Functions + R2 type declarations (zero external dependency required).
 */

export interface R2ObjectMeta {
  key: string;
  size: number;
  uploaded: Date;
  customMetadata?: Record<string, string>;
}

export interface R2ObjectBody extends R2ObjectMeta {
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
}

export interface R2ListResult {
  objects: R2ObjectMeta[];
  truncated: boolean;
  cursor?: string;
}

export interface R2BucketBinding {
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
    include?: Array<'httpMetadata' | 'customMetadata'>;
  }): Promise<R2ListResult>;
  get(key: string): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: string | ArrayBuffer | ReadableStream,
    options?: {
      httpMetadata?: { contentType?: string };
      customMetadata?: Record<string, string>;
    }
  ): Promise<R2ObjectMeta>;
  delete(keys: string | string[]): Promise<void>;
}

export interface CfEnv {
  /** R2 Bucket binding configured in Cloudflare Pages -> Settings -> Functions -> R2 bucket bindings */
  PROJECTS_BUCKET?: R2BucketBinding;
  /** Optional: Your Zero Trust team domain, e.g. "ricardosanjur.cloudflareaccess.com" */
  CF_ACCESS_TEAM_DOMAIN?: string;
  /** Optional: Your Cloudflare Access Application Audience (AUD) tag for full RS256 JWT verification */
  CF_ACCESS_AUD?: string;
}

export interface CfFunctionContext {
  request: Request;
  env: CfEnv;
  params: Record<string, string>;
}
