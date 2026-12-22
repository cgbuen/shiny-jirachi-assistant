import { SHINY_SEEDS } from '../core/shiny';
import { spreadOf } from '../core/jirachi';
import { hex4 } from '../core/checksum';
import { Card } from './controls';

/** The nine shiny seeds with the Jirachi each one gives. */
export function SeedTable() {
  return (
    <Card title="Shiny seeds">
      <p>Exactly 9 of the 65,536 possible Jirachi (one for each seed) are shiny. Every search and plan in the app aims at these. The Jirachi's seed is the save's block-0 checksum.</p>
      <p class="mute small">IVs are in the order HP, Atk, Def, SpA, SpD, Spe.</p>
      <div class="table-wrap short" tabIndex={0} role="region" aria-label="Shiny seeds">
        <table>
          <thead>
            <tr><th>Seed</th><th>Nature</th><th>IVs</th><th>Berry</th></tr>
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
