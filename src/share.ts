import { Observable } from 'rxjs';
import { parseShare, shareHash, type Shared } from './library.ts';
import { parseScriptHash, scriptHash, type Script } from './model/script.ts';

// Read once on load and again on every hashchange, then cleared, so a reload does not import it twice.
const shared$ = <T>(parse: (hash: string) => T | null): Observable<T> =>
    new Observable<T>(subscriber => {
        const read = (): void => {
            const shared = parse(location.hash);

            if (shared !== null) {
                history.replaceState(null, '', `${location.pathname}${location.search}`);
                subscriber.next(shared);
            }
        };

        read();
        window.addEventListener('hashchange', read);

        return () => {
            window.removeEventListener('hashchange', read);
        };
    });

export const sharedFormulas$ = shared$(parseShare);

export const sharedScripts$ = shared$(parseScriptHash);

const here = () => `${location.origin}${location.pathname}`;

export const shareUrl = (shared: Shared): string => `${here()}${shareHash(shared)}`;

export const scriptUrl = (script: Script): string => `${here()}${scriptHash(script)}`;
