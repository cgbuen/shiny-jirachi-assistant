import hero from '../assets/hero.png';
import { Card } from './controls';
import { SeedTable } from './seed-table';
import { RIVAL_STARTER, STARTERS } from '../core/pathfinder';
import { faintChance } from '../core/risk';

/** Background text for the About tab, written by the owner. Edit the copy here. The shiny seeds table is its own component. */
export function About() {
  return (
    <>
      <div class="flow-cols">
        <Card title="Overview">
          <img class="hero side" src={hero} alt="" width="200" height="160" />
          <p>Given a dead-battery cartridge, non-default trainer name, and gender, this tool finds paths from a brand new game (choices to make and encounters to cover) to a frame to save on that would trigger the Pokemon Colosseum Bonus Disc (US) to distribute a shiny Jirachi. Given all the necessary inputs and adjustments, this tool runs a countdown timer to that save frame.</p>
          <p>Existing guides to obtain shiny Jirachi from the Pokemon Colosseum Bonus Disc seem to depend on two frame-perfect inputs (landing on a pre-chosen TID/SID, followed by the Jirachi checksum save approximately 8 minutes later). This tool eliminates the first one. (The second frame-perfect input is still necessary.)</p>
        </Card>
        <Card title="Required hardware">
          <ul class="notes">
            <li>GameCube or Wii (a model that can play GameCube games)</li>
            <li>Game Boy Advance</li>
            <li>GameCube to Game Boy Advance link cable</li>
            <li>Pokemon Colosseum Bonus Disc (US)</li>
            <li>Pokemon Ruby or Sapphire with a dead battery</li>
          </ul>
          <details>
            <summary><strong class="group-title">Consider an advanced setup</strong></summary>
            <p class="mute small">Using OBS, you would be able to see the game, the distribution disc, and this tool all at once, side-by-side.</p>
            <ul class="notes">
              <li>A second GameCube with a Game Boy Player and original start-up disc (or Game Boy Interface, if modded)</li>
              <li>Carby, GCHD MK-II, or other means to play GameCube(s)/Wii over HDMI (one per console)</li>
              <li>A capture card with two inputs, or two one-input capture cards, or an HDMI multiviewer with one capture card</li>
              <li>OBS software</li>
            </ul>
          </details>
        </Card>
        <Card title="Before you start">
          <ul class="notes">
            <li>Each save file can only receive one Jirachi, so you have to clear existing save data and start a new save file if you did not reach your desired Jirachi seed.</li>
            <li>You can clear data using Up + Select + B at the title screen to enter the Clear Data menu.</li>
            <li>Choose NEW NAME to enter a trainer name. Do not pick a preset name, since this has not been found to work.</li>
            <li>XX:00 is the preferred/practical room clock choice since it's the default, and XX:01-59 has also been found to work, but 00:00 may be more tedious to set precisely and is untested.</li>
            <li>Mudkip is the safest starter, fainting in about 12% of runs in the tool's estimate. Treecko and Torchic faint more often, though Torchic may be easier to mash A through. See the <a href="#how">How it works</a> tab.</li>
          </ul>
        </Card>
        <Card title="During the run">
          <ul class="notes">
            <li>You are only able to receive the Jirachi distribution from the Bonus Disc once you have received the Pokedex in the lab.</li>
            <li>Aim for 3 wild grass encounters before receiving the Pokedex. The default extra delay value (9726) was calibrated to 3, and a different count may shift timing.
              <ul>
                <li>If you have fewer than 3, trigger more encounters before going back to the lab.</li>
                <li>If you hit 4, restart the whole process.</li>
              </ul>
            </li>
            <li>Back at the lab, check off the species you met in this tool's Game Options panel (shown once you have committed to a target). It lists the options for you to set in your game's OPTION menu.</li>
            <li>The save process: you will need to save twice. On the second save, an additional prompt asks to confirm that you want to overwrite your previous save. Choosing "Yes" there is the frame to save on. That is the final cue.</li>
          </ul>
          <div class="notice quiet" role="note">
            <strong class="group-title">Known limits</strong>
            <p>Follow the steps above and nothing else. Only the straight route (new game, clock, starter, Routes 101 and 103 encounters, back to the lab, then the save) has been tested working. Anything else, like giving your starter a nickname, catching or defeating wild Pokemon, blacking out, healing at a Pokemon Center, buying items at a Poke Mart, or going onto other routes, may add RNG advances that the plan does not account for. Such runs should be treated as invalid.</p>
          </div>
        </Card>
        <Card title="Assistant notes">
          <ul class="notes">
            <li>Keep the browser page/tab for this tool in front and visible (as your timing may otherwise be throttled).</li>
            <li>For audio cues, Bluetooth has a risk of adding audio delay.</li>
            <li>This tool will work offline. You can also build your own local copy from the <a href="https://github.com/cgbuen/shiny-jirachi-assistant">project codebase</a>.</li>
            <li>Your log data is saved directly to your browser only. Clearing site data, using a private window, or switching browsers loses the log. A local copy keeps its own separate log.</li>
            <li>Use Export JSON to save a backup of your log, and Import JSON to restore it or move entries between browsers and copies.</li>
          </ul>
        </Card>
      </div>
      <div class="two even">
        <Card title="License">
          <p>Licensed under GPL-2.0-or-later. <a href="https://github.com/cgbuen/shiny-jirachi-assistant">Source code</a>. Includes Preact (MIT). The four beep sounds are FlowTimer's files and are not covered by this license.</p>
          <p>The artwork is by cgbuen and is licensed under <a href="https://creativecommons.org/licenses/by-nc-nd/4.0/">CC BY-NC-ND 4.0</a>. This covers the drawings only, not the Pokemon character they show.</p>
          <p>Unofficial fan tool, not affiliated with Nintendo, Game Freak, Creatures Inc., or The Pokemon Company.</p>
        </Card>
        <Card title="Support">
          <p>This tool is free to use, and if it helped you, consider supporting me by visiting my <a href="#" target="_blank" rel="noopener noreferrer">web store</a>.</p>
        </Card>
      </div>
    </>
  );
}

/** The faint chance over a whole run for each starter, by the player's gender (so the rival), computed from the model so it cannot drift from it. */
function FaintTable() {
  const pct = (g: 'Boy' | 'Girl', st: (typeof STARTERS)[number]) => `${Math.round(faintChance(g, st) * 100)}%`;
  return (
    <div class="table-wrap short" tabIndex={0} role="region" aria-label="Faint risk by starter">
      <table>
        <thead>
          <tr><th>Starter</th><th>Rival's Pokemon</th><th>Boy (rival May)</th><th>Girl (rival Brendan)</th></tr>
        </thead>
        <tbody>
          {[...STARTERS].reverse().map((st) => (
            <tr key={st}><td>{st}</td><td>{RIVAL_STARTER[st]}</td><td class="m">{pct('Boy', st)}</td><td class="m">{pct('Girl', st)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The How it works tab: how the risk level is worked out, and the sources. */
export function HowItWorks() {
  return (
    <div class="flow-cols">
        <Card title="How a run is planned">
          <p>After the TID and SID are generated, the plan is a play time to save on and the game options to set. Which options you need depends on the wild encounters you meet, so the Game Options list updates as you check off the species you saw. The countdown target only moves to a different play time when no combination of option changes reaches a shiny seed frame.</p>
        </Card>
        <SeedTable />
        <Card title="What the risk level means">
          <p>The Run tab's Target step rates a path as Low, Medium or High risk. Risk is the chance that the run goes wrong, from two causes: no play time reaches a shiny frame for the encounters you meet, or your starter faints. It does not include how hard it is to land the save on the right frame.</p>
          <p>For each combination of encounters, the run works if the path covers it and your starter does not faint. The tool adds these up by how likely each combination is, and the chance left over is the overall risk. Low is under 15%, Medium under 35%, and High above.</p>
          <p>The Overall risk column in the starter and clock table and the Risk column on each play time use this. The banner above them names the path and faint parts on their own.</p>
        </Card>
        <Card title="Path risk">
          <ul class="notes">
            <li>Each play time is checked against all 8 combinations of Zigzagoon, Wurmple and Wingull you might meet in the wild grass. A combination counts by how likely it is, so the rare ones with Wingull count for little.</li>
            <li>A combination a play time does not reach still counts as covered when a nearby play time in your window does. That is a time shift, and the Time shifts column says how many a play time needs and how far the worst one moves it.</li>
            <li>Path risk is Low when the covered combinations make up at least 95% of runs, Medium at least 80%, and High less than that.</li>
            <li>The encounter odds are Route 101: Poochyena 10%, Zigzagoon 45%, Wurmple 45%. Route 103: Poochyena 30%, Zigzagoon 60%, Wingull 10%. Each of the 2 big grass patches on a route is assumed to give a battle 60% of the time, and any battles missing from the 3 needed are added on Route 101. The 60% is an estimate checked against logged runs, not a number from the game.</li>
          </ul>
        </Card>
        <Card title="Faint risk">
          <ul class="notes">
            <li>Your starter does not heal between the rival battle and the wild battles, and a faint ends the run. The tool simulates both many times, with your starter at level 5 and random IVs and nature, attacking every turn in the rival battle and trying to run in the wild battles.</li>
            <li>A boy meets May and a girl meets Brendan. The rival's starter is the one that beats yours. Its IVs are all 0, and its nature is fixed by the rival's name, its species and your gender.</li>
            <li>The rival picks moves by a score. It often uses Leer while your HP is above 70%, which lowers your Defense. It rarely uses Growl. It always takes a move that would knock you out.</li>
            <li>In a wild battle you leave at once if your Speed is at least the wild Pokemon's. Otherwise the chance to leave starts low, rises a little with each failed try, and each failed try gives it a free attack. Wingull is the one Torchic often cannot outrun, which is why Wingull adds to Torchic's risk and barely to Mudkip's or Treecko's.</li>
          </ul>
          <p class="mute small">The chance of fainting somewhere in a whole run, by starter and gender:</p>
          <FaintTable />
        </Card>
        <Card title="What the estimate leaves out">
          <ul class="notes">
            <li>Your own play can differ: misses and critical hits are part of the estimate, but healing, extra battles and other detours are not.</li>
            <li>A faint, a blackout, or a count of battles other than 3 changes the game's timing and ends the run. The risk level estimates the faint and encounter parts only.</li>
          </ul>
        </Card>
        <Card title="Sources">
          <ul>
            <li><a href="https://web.archive.org/web/20190331004129/http://www.geocities.jp/ginzaru_xd/">rschecksum</a> · ginzaru</li>
            <li><a href="https://github.com/Admiral-Fish/RNGReporter">RNG Reporter</a> · Admiral-Fish & more contributors</li>
            <li><a href="https://github.com/stringflow/FlowTimer-Java">FlowTimer</a> · stringflow</li>
            <li><a href="https://www.youtube.com/watch?v=ZyXQyMUs8S8">YouTube guide</a> · Professor Rex</li>
            <li><a href="https://www.youtube.com/watch?v=mCVlYlHl4TI">YouTube guide</a> · Papa Jefe</li>
            <li><a href="https://www.reddit.com/r/pokemonrng/comments/fk7fve/wishmkr_jirachi_rng/">Dissembled Bonus Disc binary post</a> · DRayX17</li>
            <li><a href="https://github.com/pret/pokeruby">pokeruby</a> · pret & more contributors</li>
            <li><a href="https://bulbapedia.bulbagarden.net/">Bulbapedia</a></li>
            <li><a href="https://www.serebii.net/">Serebii</a></li>
          </ul>
        </Card>
    </div>
  );
}
