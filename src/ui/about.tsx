import hero from '../assets/hero.png';
import { Card } from './controls';
import { SeedTable } from './seed-table';

/** Background text for the About tab, written by the owner. Edit the copy here. The shiny seeds table is its own component. */
export function About() {
  return (
    <>
      <img class="hero" src={hero} alt="" width="200" height="160" />
      <div class="two even">
        <div>
          <Card title="Overview">
            <p>Given a dead-battery cartridge, non-default trainer name, and gender, this tool finds paths from a brand new game (choices to make and encounters to cover) to a frame to save on that would trigger the Pokemon Colosseum Bonus Disc (US) to distribute a shiny Jirachi. Given all the necessary inputs and adjustments, this tool runs a countdown timer to that save frame.</p>
            <p>After the TID and SID are generated, paths are dictated by wild encounters and game options. The game options you need to change will update accordingly, and the target countdown time only moves when no combination of game option adjustments reaches a shiny seed frame.</p>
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
              <summary class="group-title">Consider an advanced setup</summary>
              <p class="mute small">Using OBS, you would be able to see the game, the distribution disc, and this tool all at once, side-by-side.</p>
              <ul class="notes">
                <li>A second GameCube with a Game Boy Player and original start-up disc (or Game Boy Interface, if modded)</li>
                <li>Carby, GCHD MK-II, or other means to play GameCube(s)/Wii over HDMI (one per console)</li>
                <li>A capture card with two inputs, or two one-input capture cards, or an HDMI multiviewer with one capture card</li>
                <li>OBS software</li>
              </ul>
            </details>
          </Card>
          <SeedTable />
        </div>
        <div>
          <Card title="Game notes">
            <strong class="group-title">Before you start</strong>
            <ul class="notes">
              <li>Each save file can only receive one Jirachi, so you have to clear existing save data and start a new save file if you did not reach your desired Jirachi seed.</li>
              <li>You can clear data using Up + Select + B at the title screen to enter the Clear Data menu.</li>
              <li>Choose NEW NAME to enter a trainer name. Do not pick a preset name, since this has not been found to work.</li>
              <li>XX:00 is the preferred/practical room clock choice since it's the default, and XX:01-59 has also been found to work, but 00:00 may be more tedious to set precisely and is untested.</li>
              <li>Torchic may be an easier starter to mash A through, but Mudkip may be a better choice by virtue of base stats, as it could be easier to defeat the rival.</li>
            </ul>
            <strong class="group-title">During the run</strong>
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
            <strong class="group-title">Known limits</strong>
            <ul class="notes">
              <li>Only straight minimal runs (no detours) have been tested working.
                <span class="mute small aside-line">Not tested, since runs are meant to skip or avoid them: starter nickname, wild encounter catches/defeats, blacking out, Pokemon Center healing, Poke Mart purchases, potions, straying off onto other routes, etc.</span>
              </li>
              <li>Not every minimal run reaches a shiny frame due to combinations of wild grass encounters. The Coverage column in the Run tab's Target step shows how many of the 8 (2<sup>3</sup>) possible combinations of Zigzagoon, Wurmple, and Wingull encounters can reach one.</li>
            </ul>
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
      </div>
      <div class="two even">
        <div>
          <Card title="Sources">
            <ul>
              <li><a href="https://web.archive.org/web/20190331004129/http://www.geocities.jp/ginzaru_xd/">rschecksum</a> · ginzaru</li>
              <li><a href="https://github.com/Admiral-Fish/RNGReporter">RNG Reporter</a> · (many names)</li>
              <li><a href="https://github.com/stringflow/FlowTimer-Java">FlowTimer</a> · stringflow</li>
              <li><a href="https://www.youtube.com/watch?v=ZyXQyMUs8S8">YouTube guide</a> · Professor Rex</li>
              <li><a href="https://www.youtube.com/watch?v=mCVlYlHl4TI">YouTube guide</a> · Papa Jefe</li>
              <li><a href="https://www.reddit.com/r/pokemonrng/comments/fk7fve/wishmkr_jirachi_rng/">Dissembled Bonus Disc binary post</a> · DRayX17</li>
            </ul>
          </Card>
        </div>
        <div>
          <Card title="License">
            <p>Licensed under GPL-2.0-or-later. <a href="https://github.com/cgbuen/shiny-jirachi-assistant">Source code</a>. Includes Preact (MIT). The four beep sounds are FlowTimer's files and are not covered by this license.</p>
            <p>The artwork is by cgbuen and is licensed under <a href="https://creativecommons.org/licenses/by-nc-nd/4.0/">CC BY-NC-ND 4.0</a>. This covers the drawings only, not the Pokemon character they show.</p>
            <p>Unofficial fan tool, not affiliated with Nintendo, Game Freak, Creatures Inc., or The Pokemon Company.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
