export type * from './webhooks.js';

export interface VerifyWebhookOptions {
    /** The signing secret of this installation, from the app's Webhooks tab in AlianHub. */
    secret: string;
    /** The request body exactly as it arrived, before JSON.parse. */
    body: string | Uint8Array;
    /** The `X-AlianHub-Signature` header. */
    signature: string | string[] | null | undefined;
}

/** True when the body was signed with this secret. */
export declare function verifyWebhook(options: VerifyWebhookOptions): boolean;
