# Ideas

English · [Español](../es/ideas.md) · [Home](../../README.md)

> **How to read the marks.** **[VT40X]** checked on a real VT40X. **[Official]** from VOX documentation. **[Third party]** from another project, not checked here. **[Untested]** an assumption, a deduction, or a feature not yet tried on an amp.

None of this is done, except where noted. Everything is **[Untested]** unless it carries another mark.

## With what the amp already has

- **Tones by conversation.** Ask for "a neoclassical lead" and correct it with "less gain, more body". The basic tools already exist.
- **Memory of taste.** Note what you liked, with which guitar and on which song, and start from there. The library already has fields for song, guitar and comments.
- **Tones per song.** A list without the limit of 8, stepping forward with a key or a MIDI pedal connected to the PC.
- **Delay from the tempo.** A quarter note lasts 60000 / BPM milliseconds; the delay accepts 30 to 1200 ms **[Official]**, so a quarter note fits from 50 BPM up.
- **Gradual transitions.** Move several parameters little by little. We still need to measure how many messages per second the amp accepts, and whether jumps are audible.
- **Factory programs as a starting point.** The protocol allows reading them. **[Official]**
- **Your own starting values** for each pedal, using the customised data. **[Official]**

## With the sound

- **Compare with a recording.** Listen to the sound and suggest settings. This is the most uncertain one: a recording mixes guitar, microphone, room and other instruments. The amp's USB carries no audio **[VT40X]**, so it needs an audio interface or a microphone.

## Effects the amp does not have

- The protocol only allows choosing among the built-in models and effects. **[Official]**
- A web search found no modified firmware for this series. Not finding it does not prove it does not exist. **[Third party]**
- Going out of range does not look like a way in: a VT100X rejected a gain of 101. **[Third party: pi-velvetronix, docs/testing.md]**
- **Processing outside the amp** would allow new effects, with an audio interface:
  - Before: guitar → interface → PC → amp input. Level, impedance and latency need care.
  - After: headphone output → interface → PC → speakers or headphones. That output mutes the amp's speaker. **[Official]**
  - Back into the amp through AUX IN: avoid a loop if the signal is taken from the headphone output.
