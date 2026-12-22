/** Help text for the tooltips that explain which way to change the Bias. */

/** The Bias field in Settings. */
export const BIAS_TIP = 'Bias is added to every Offset: a positive bias makes the final cue come later, a negative one earlier. If your saves keep landing early, raise it by the miss (10 frames early: add 10). If they land late, lower it. Add to the current value, do not replace it. It covers all the steady lag between the cue and the save (your reaction, the screen or speaker, the controller) and is kept for each cue type.';

/** The Identified column in the Log, where the shift is shown. */
export const SHIFT_TIP = 'The shift is how far the identified save was from the aimed play time: negative means early, positive means late. If it is early every time, raise Bias in Settings by that many frames (10 frames early: add 10). If it is late, lower it. Add to the current Bias, do not replace it.';
