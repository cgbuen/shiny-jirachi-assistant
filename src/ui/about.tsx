import { Card } from './controls';
import { SeedTable } from './seed-table';

/**
 * Background the owner writes up. Edit the text here. The nine shiny seeds table sits at the end (it used to be on the Calculator tab).
 * The starting text below only states what the SPEC and the device checklist already record.
 */
export function About() {
  return (
    <>
      <Card title="Dead battery">
        <p>On a cartridge with a dead battery the game's starting seed is fixed, so the TID and SID it makes depend only on how many frames passed since power on. The room clock also starts at 10:00 and does not move. This is why a TID tells the app where on the frame count the console is, and why the Run can plan from it.</p>
      </Card>
      <Card title="Names">
        <p>Type the name on the keyboard screen. Do not pick a preset name such as SEAN. In the device checks, typed names matched the checksum model in every run and preset names did not, and the reason is not known.</p>
      </Card>
      <SeedTable />
    </>
  );
}
