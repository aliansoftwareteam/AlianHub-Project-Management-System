import type * as Client from './index.js';

declare global {
    /** Set by `dist/alianhub.js` when it is loaded with a plain <script>. */
    var AlianHub: Pick<typeof Client, 'AlianHubError' | 'createApp' | 'languageTag'>;
}

export {};
