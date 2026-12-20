import { SHINY_SEEDS } from '../core/shiny';
import { spreadOf } from '../core/jirachi';
import { hex4 } from '../core/checksum';
import { Card } from './controls';

/** The nine shiny seeds with the Jirachi each one gives. */
export function SeedTable() {
  return (
    <Card title="The nine shiny seeds">
      <p class="mute small">Every search and plan in the app aims at these. The Jirachi's seed is the save's block-0 checksum.</p>
      <div class="table-wrap short" tabIndex={0} role="region" aria-label="Shiny seeds">
        <table>
          <thead>
            <tr><th class="m">Seed</th><th>Nature</th><th class="m">IVs HP/Atk/Def/SpA/SpD/Spe</th><th>Berry</th></tr>
          </thead>
          <tbody>
            {SHINY_SEEDS.map((seed) => {
              const s = spreadOf(seed);
              return (
                <tr key={seed}>
                  <td class="m">{hex4(seed)}</td><td>{s.nature}</td><td class="m">{s.ivs.join('/')}</td><td>{s.berry}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
