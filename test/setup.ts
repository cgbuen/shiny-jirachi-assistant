import { beforeEach } from 'vitest';

// The tab lives in the URL hash, so each test starts on the Run tab.
beforeEach(() => {
  if (typeof window !== 'undefined') window.history.replaceState(null, '', window.location.pathname);
});
