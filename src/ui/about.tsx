import { Card } from './controls';
import { SeedTable } from './seed-table';

/**
 * Background the owner writes up. Edit the text here. The nine shiny seeds table sits at the end (it used to be on the Calculator tab).
 * The starting text below only states what the SPEC and the device checklist already record.
 */
export function About() {
  return (
    <>
      <Card title="Overview">
        <p>Given a dead battery cartridge, non-default trainer name, and gender, find paths (choices to make and encounters) to a frame to save on that would trigger a shiny Jirachi distribution.</p>
        <p>After TID/SID generation, paths are dictated by wild encounters and game options.</p>
        <p>Existing guides to obtain shiny Jirachi from the Pokemon Colosseum bonus disc seem to depend on two frame-perfect inputs (an optimally pre-decided TID/SID to land to, followed by the Jirachi checksum save approximately 8 minutes later). This tool is meant to help eliminate the need for the first frame-perfect input. (The other frame-perfect input is still necessary.)</p>
      </Card>
      <Card title="Required hardware">
        <ul>
          <li>GameCube</li>
          <li>Game Boy Advance (or Game Boy Player, either with disc or Game Boy Interface, if your GameCube is modded)</li>
          <li>GameCube to Game Boy Advance link cable</li>
          <li>Pokemon Colosseum Bonus Disc (US)</li>
          <li>Pokemon Ruby or Sapphire with dead battery</li>
        </ul>
      </Card>
      <Card title="Game notes">
        <ul>
          <li>Choose NEW NAME to enter a trainer name. Do not pick a preset name as this has not been found to work.</li>
          <li>XX:00 is the preferred/practical room clock choice since it's the default, and XX:01-59 has also been found to work, but 00:00 is hard to precisely set and is untested.</li>
          <li>Torchic may be an easier starter to mash A through, but Mudkip may be a better choice by virtue of base stats, as it could be easier to defeat your rival's starter.</li>
          <li>Aim for 3 wild grass encounters. The default extra delay (9726) was calibrated to 3, and a different count may shift timing.</li>
          <li>Only straight minimal runs have been tested working (i.e. the following have not been tested since runs skip/avoid these: starter nickname, wild encounter catches/defeats, more than 3 encounters, blacking out, Pokemon Center healing, Poke Mart purchases, potions, straying off onto other routes, etc.)</li>
          <li>Not all minimal runs may lead to a shiny frame.</li>
        </ul>
      </Card>
      <Card title="Assistant notes">
        <ul>
          <li>Keep the page/tab in front and visible (as your timing may otherwise be throttled).</li>
          <li>For audio cues, Bluetooth has a risk of adding audio delay.</li>
          <li>Your log data is saved directly to your browser only. Clearing site data, using a private window, or switching browsers loses the log. You can use the Export JSON button to save a backup.</li>
        </ul>
      </Card>
      <SeedTable />
    </>
  );
}
