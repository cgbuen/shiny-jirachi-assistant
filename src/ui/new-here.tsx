import { useState } from 'preact/hooks';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';

const SECTION = 'newHereDismissed';

/** A one-line pointer to the About tab for first-time visitors. Stays gone once dismissed. */
export function NewHere({ store, onOpenAbout }: { store: KeyValueStore | undefined; onOpenAbout: () => void }) {
  const [dismissed, setDismissed] = useState(() => readAll(store).data[SECTION] === true);
  if (dismissed) return null;
  const dismiss = () => { writeSection(store, SECTION, true); setDismissed(true); };
  return (
    <div class="notice new-here" role="note">
      <p>New here? Check out the <a href="#about" onClick={(e) => { e.preventDefault(); onOpenAbout(); }}>About tab</a>.</p>
      <button type="button" class="btn" onClick={dismiss}>Dismiss</button>
    </div>
  );
}
