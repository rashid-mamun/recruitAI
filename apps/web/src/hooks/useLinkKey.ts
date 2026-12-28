import { useMemo } from 'react';

/** The key in a link from an email. After the # it never reaches a server log or another site. */
export const useLinkKey = () => useMemo(() => window.location.hash.slice(1), []);
