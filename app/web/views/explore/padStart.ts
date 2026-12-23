/* Did the person just open the pad? Then the line with the frame starts to play. A restart of the page is silent. */

let wanted = false;

export const startSoundOnOpen = () => void (wanted = true);

/** True one time after each opening. */
export function takeSoundStart(): boolean {
  const was = wanted;
  wanted = false;
  return was;
}
