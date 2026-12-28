import hero from '../assets/hero.png';
import { Card, InfoTip } from './controls';
import { SeedTable } from './seed-table';
import { RIVAL_STARTER, STARTERS } from '../core/pathfinder';
import { faintChance } from '../core/risk';
import { OUTCOMES } from '../core/planner';
import { OUTCOME_WEIGHTS } from '../core/score';

/** Tooltip detail from the decomp (pret/pokeruby), checked against the source. The bullets next to them say the same thing in plain words. */
const RIVAL_TIP = "All six of the rival's IVs are 0. Its nature is not stored anywhere. The game works it out from a number built from the rival's names: 0x78 for May or 0x88 for Brendan, plus the letter codes of the trainer name and the species name added together and shifted left 8 bits. The nature is the remainder of that number divided by 25. That gives May a Lonely Treecko, Calm Torchic and Quiet Mudkip, and Brendan a Calm Treecko, Naive Torchic and Hasty Mudkip. Source: pokeruby, battle_main.c (CreateNPCTrainerParty) and pokemon_3.c (GetNatureFromPersonality).";
const BATTLE_TIP = "On each step onto grass the game rolls a number from 0 to 2879 and starts a battle if it is under the route's rate times 16. Routes 101 and 103 have a rate of 20, so 320 out of 2880, or 11.1%. A step onto grass from a tile that is not grass first has to pass a 60% roll, which makes that step 6.7%. When a battle starts, the species comes from a table of 12 slots with set odds. The tool counts the fewest grass tiles each route needs (10 and 11), as one unbroken run each, and ignores the way back. Source: pokeruby, wild_encounter.c (StandardWildEncounter).";

const ESCAPE_TIP = "If your starter's Speed is below the wild Pokemon's, the game takes your Speed times 128 divided by its Speed, and adds 30 for every failed try before this one. If that number is higher than a random number from 0 to 255, you get away. Numbers above 255 wrap around. A failed try also gives the wild Pokemon a free attack. If your Speed is equal or higher, you always escape. Source: pokeruby, battle_main.c (TryRunFromBattle).";
const AI_TIP = "The rival's AI gives every move a score that starts at 100 and picks the highest, choosing at random between ties. A damaging move that would knock you out gets +4. Leer and Growl lose points. Growl loses 2 about 80% of the time unless the rival's or your first type is Normal, Fighting, Ground, Rock, Bug or Steel. Leer skips that penalty while the rival's HP is at least 70%, but loses 2 once your HP is 70% or below. So a rival Treecko often ties its attack with Leer, and a rival Torchic or Mudkip rarely ties with Growl. Source: pokeruby, battle_ai_scripts.s (AI_CheckViability and AI_TryToFaint).";
const SIM_TIP = "Each simulated battle uses the game's damage steps in order: base damage from level, power, Attack and Defense, doubled on a critical hit (1 in 16), times 1.5 for a same-type move, times type effectiveness, then times a random 85% to 100%. Moves can miss by their accuracy. Your starter is level 5 with random IVs and nature, starts the run at full HP (the game heals it after the first battle) and only uses its first attack against the rival. A critical hit ignores your lowered Attack and the target's raised Defense. The wild Pokemon use their real level ranges (2 to 3 on Route 101, 2 to 4 on Route 103) with random IVs and nature, and pick a random move. A fixed random seed makes the table come out the same every time. Source: pokeruby, calculate_base_damage.c (CalculateBaseDamage) and battle_script_commands.c.";
const RNG_TIP = "The game's random number generator advances once every frame, and again whenever something calls it, such as opening the Pokedex. So extra time in a menu or a battle shifts every later result. Source: pokeruby, main.c (VBlankIntr) and pokedex.c (CB2_InitPokedex).";

/** Background text for the About tab, written by the owner. Edit the copy here. The shiny seeds table is its own component. */
export function About() {
  return (
    <>
      <div class="cols">
        <div class="col">
          <Card title="Overview">
            <img class="hero side" src={hero} alt="" width="200" height="160" />
            <p>This tool finds paths from a new game on a dead-battery cartridge to a save frame that would trigger the Pokemon Colosseum Bonus Disc to distribute a shiny Jirachi. After all necessary inputs and adjustments, you'll see a countdown timer to that save frame.</p>
            <p>Existing guides to obtain shiny Jirachi from the Pokemon Colosseum Bonus Disc seem to depend on two frame-perfect inputs, each within 1/60th of a second: A) landing on a pre-chosen TID/SID, and B) the Jirachi checksum save (approximately 8 minutes later). This tool eliminates the first one (though the second frame-perfect input is still necessary).</p>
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
              <li>You can clear data using Up + Select + B at the title screen to enter the "Clear Data" menu.</li>
              <li>Choose NEW NAME to enter a trainer name. Do not pick a preset name, since this has not been found to work.</li>
              <li>XX:00 is the preferred/practical room clock choice since it's the default, and XX:01-59 has also been found to work, but 00:00 may be more tedious to set precisely.</li>
              <li>Mudkip is the safest starter, fainting in about 12% of runs in the tool's estimate. Treecko and Torchic faint more often, though Torchic may be easier to mash A through. See the <a href="#how">How it works</a> tab.</li>
            </ul>
          </Card>
        </div>
        <div class="col">
          <Card title="During the run">
            <ul class="notes">
              <li>You are only able to receive the Jirachi distribution from the Bonus Disc once you have received the Pokedex in the lab.</li>
              <li>Aim for 3 wild grass encounters before receiving the Pokedex. The default extra delay value (9726) was calibrated to 3, and a different count may shift timing.
                <ul>
                  <li>If you have fewer than 3, trigger more encounters before going back to the lab.</li>
                  <li>If you hit 4, restart the whole process.</li>
                </ul>
              </li>
              <li>Back at the lab, check off the species you met (the ones the game records as seen in the Pokedex) in this tool's "Game Options" panel (shown once you have committed to a target). It lists the options for you to set in your game's OPTION menu.</li>
              <li>Some encounter combinations may not leave any shiny result at your target's play time, but the panel can suggest a nearby time: click "Move target", and the final cue moves to match. This is referred to as a "time shift".</li>
              <li>The save process: you will need to save twice. On the second save, an additional prompt asks to confirm that you want to overwrite your previous save. Choosing "Yes" there is the frame to save on. That is the final cue.</li>
            </ul>
            <p class="group-title">Known limits</p>
            <p>Follow the steps above and nothing else. Only the straight route (new game, clock, starter, Routes 101 and 103 encounters, back to the lab, then the save) has been tested working. Anything else, like giving your starter a nickname, catching or defeating wild Pokemon, blacking out, healing at a Pokemon Center, buying items at a Poke Mart, opening the Pokedex or other menus the steps above do not mention, or going onto other routes, may add RNG advances that the plan does not account for. Such runs should be treated as invalid.<InfoTip text={RNG_TIP} /></p>
          </Card>
          <Card title="Assistant notes">
            <ul class="notes">
              <li>Keep the browser page/tab for this tool in front and visible (as your timing may otherwise be throttled).</li>
              <li>For audio cues, Bluetooth has a risk of adding audio delay.</li>
              <li>This tool will work offline. You can also build your own local copy from the <a href="https://github.com/cgbuen/shiny-jirachi-assistant">project codebase</a>.</li>
              <li>Your log data is saved directly to your browser only. Clearing site data, using a private window, or switching browsers loses the log. A local copy keeps its own separate log.</li>
              <li>Use "Export JSON" to save a backup of your log, and "Import JSON" to restore it or move entries between browsers and copies.</li>
            </ul>
          </Card>
        </div>
      </div>
      <div class="two even">
        <Card title="License">
          <p>Licensed under GPL-2.0-or-later. <a href="https://github.com/cgbuen/shiny-jirachi-assistant">Source code</a> (full credits are in the NOTICE file). Includes Preact (MIT). The four beep sounds are FlowTimer's files and are not covered by this license.</p>
          <p>The artwork is by cgbuen and is licensed under <a href="https://creativecommons.org/licenses/by-nc-nd/4.0/">CC BY-NC-ND 4.0</a>. This covers the drawings only, not the Pokemon character they show.</p>
          <p>Unofficial fan tool, not affiliated with Nintendo, Game Freak, Creatures Inc., or The Pokemon Company.</p>
        </Card>
        <Card title="Support this project">
          <p>This tool is free to use, and if it helped you, consider supporting the project by visiting my <a href="https://store.cgbuen.io" target="_blank" rel="noopener noreferrer">store</a>.</p>
          <p>For feedback or suggestions, DM me on Discord at cgbuen or <a href="https://github.com/cgbuen/shiny-jirachi-assistant/issues" target="_blank" rel="noopener noreferrer">file an issue</a> on GitHub, and at the very least I'll respond in my head.</p>
        </Card>
      </div>
    </>
  );
}

/** The faint chance over a whole run for each starter, by the player's gender (so the rival), computed from the model so it cannot drift from it. */
function FaintTable() {
  const pct = (g: 'Boy' | 'Girl', st: (typeof STARTERS)[number]) => `${(faintChance(g, st) * 100).toFixed(1)}%`;
  return (
    <div class="table-wrap short" tabIndex={0} role="region" aria-label="Faint risk by starter">
      <table>
        <thead>
          <tr><th>Starter</th><th>Rival's Pokemon</th><th>Boy (vs May)</th><th>Girl (vs Brendan)</th></tr>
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

/** The chance of each combination of species met over a run, computed from the model so it cannot drift from it. */
function OutcomeTable() {
  return (
    <div class="table-wrap short" tabIndex={0} role="region" aria-label="Chance of each encounter combination">
      <table>
        <thead>
          <tr><th>Species met</th><th>Chance</th></tr>
        </thead>
        <tbody>
          {OUTCOMES.map((o, i) => (
            <tr key={o.label}><td>{o.label === 'none' ? 'None of the three (Poochyena only)' : o.label.includes('+') ? o.label : `${o.label} only`}</td><td class="m">{(OUTCOME_WEIGHTS[i]! * 100).toFixed(1)}%</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The How it works tab: how the risk level is worked out, and the sources. */
export function HowItWorks() {
  return (
    <>
      <div class="cols">
        <div class="col">
          <Card title="How a run is planned">
            <p>After the TID and SID are generated, the plan is to land on a play time to save on and the game options to set. The options you need depend on the wild encounters you meet, so the "Game Options" panel updates as you check off the species you saw. The countdown target only moves to a different play time when no combination of option changes reaches a shiny seed frame.</p>
          </Card>
          <Card title="What the risk level means">
            <p>The Run tab's Target step rates a path as Low, Medium or High risk. Risk is the chance that the run goes wrong, from two causes: no play time reaches a shiny frame for the encounters you meet, or your starter faints. (It does not include how hard it is to land the save on the right frame.)</p>
            <p>The tool works this out for each combination of encounters and adds the results up by how likely each combination is. The line between Low and Medium is 15%, and the line between Medium and High is 35%.</p>
            <p>The "Overall risk" column in the "Other starters and clocks" table and the "Risk" column on the "Targets" table use this. The individual path and faint risk levels are described in the banner above the tables.</p>
          </Card>
          <Card title="Path risk">
            <ul class="notes">
              <li>Each play time is checked against all 8 combinations of Zigzagoon, Wurmple and Wingull you might meet in the wild grass. A combination counts by how likely it is, so the rare ones with Wingull count for little.</li>
              <li>A combination that a play time does not reach still counts as covered when a nearby play time in your window does. That is defined as a time shift, and the "Time shifts" column says how many time shifts a play time needs and how far the worst one moves it.</li>
              <li>A path is Low risk when it reaches a shiny seed in at least 95% of cases, and Medium when it reaches one in at least 80%.</li>
              <li>The encounter odds are Route 101: Poochyena 10%, Zigzagoon 45% and Wurmple 45%. Route 103: Poochyena 30%, Zigzagoon 60% and Wingull 10%. The grass on the way out is taken as the fewest tiles each route needs, 10 on Route 101 and 11 on Route 103.</li>
              <li>The game can start a battle on each step onto grass, about 11% of the time. The first step in from a path is 60% of that. That averages to about 2.2 battles in all, so about 6 in 10 runs need extra battles. Any battles missing from the 3 needed are intended to be added on Route 101, on the way back to the lab.</li>
              <li>Over a whole run, the chance of meeting each combination of species works out to:<InfoTip text={BATTLE_TIP} /></li>
            </ul>
            <OutcomeTable />
          </Card>
        </div>
        <div class="col">
          <Card title="Faint risk">
            <ul class="notes">
              <li>Fainting ends the run, but you are also not intended to heal at any point, nor to catch any other Pokemon, as these all add RNG advances not accounted for by the minimal run plan.</li>
              <li>Base stats matter more than type matchups in the rival battle, since starter Pokemon only have Normal-type attacks at this point. Mudkip has the most HP, Attack and overall bulk. Treecko is the fastest but has the lowest Defense, which makes it especially risky against a rival Torchic. That same drawback makes a rival Treecko an easier opponent if you choose Mudkip.</li>
              <li>The IVs of the rival's starter are all 0. The game works out its nature from the rival's name and gender plus the starter's species, so each starter you pick meets a rival Pokemon with a different nature.<InfoTip text={RIVAL_TIP} /></li>
              <li>The rival's battle strategy picks moves by a score. A rival Treecko often uses Leer while your HP is above 70%, which lowers your Defense. A rival Torchic or Mudkip rarely uses Growl. The rival always prioritizes a move that would knock you out.<InfoTip text={AI_TIP} /></li>
              <li>In a wild encounter battle, you are intended to always run, which is always successful if your starter's Speed stat is equal to or higher than the opposing Pokemon's. Otherwise, the chance to escape starts low and rises a little with each failed attempt, but each failed attempt gives the opposing Pokemon a free attack. Torchic often cannot outspeed Wingull, which adds a lot of faint risk for Torchic, a little for Mudkip and none for Treecko.<InfoTip text={ESCAPE_TIP} /></li>
              <li>The table below comes from simulating 100,000 runs for each of the 8 encounter combinations, for each starter and character gender. In every simulated run you never heal, only use attacking moves in the rival battle (as in mashing A), and run from every wild encounter. Misses and critical hits are included. The results are added up by how likely each combination is:<InfoTip text={SIM_TIP} /></li>
            </ul>
            <FaintTable />
          </Card>
          <SeedTable />
        </div>
      </div>
      <div class="two even">
        <Card title="Sources">
          <ul>
            <li><a href="https://web.archive.org/web/20190331004129/http://www.geocities.jp/ginzaru_xd/">rschecksum</a> · ginzaru</li>
            <li><a href="https://github.com/Admiral-Fish/RNGReporter">RNG Reporter</a> · Admiral-Fish & more contributors</li>
            <li><a href="https://github.com/stringflow/FlowTimer-Java">FlowTimer</a> · stringflow</li>
            <li><a href="https://www.youtube.com/watch?v=ZyXQyMUs8S8">YouTube guide</a> · Professor Rex</li>
            <li><a href="https://www.youtube.com/watch?v=mCVlYlHl4TI">YouTube guide</a> · Papa Jefe</li>
            <li><a href="https://www.reddit.com/r/pokemonrng/comments/fk7fve/wishmkr_jirachi_rng/">Disassembled Bonus Disc binary post</a> · DRayX17</li>
            <li><a href="https://github.com/pret/pokeruby">pokeruby</a> · pret & more contributors</li>
            <li><a href="https://bulbapedia.bulbagarden.net/">Bulbapedia</a></li>
            <li><a href="https://www.serebii.net/">Serebii</a></li>
          </ul>
        </Card>
      </div>
    </>
  );
}
