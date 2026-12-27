# The amp

English · [Español](../es/ampli.md) · [Home](../../README.md)

> **How to read the marks.** **[VT40X]** checked on a real VT40X. **[Official]** from VOX documentation. **[Third party]** from another project, not checked here. **[Untested]** an assumption, a deduction, or a feature not yet tried on an amp.

## Connection on Linux

- It identifies over USB as `0944:0132`, manufacturer "VOX Amplification Ltd.", product "Valvetronix X", with no serial number. **[VT40X]**
- It only offers MIDI over USB. It does not show up as a sound card, so it cannot record or play audio through that cable. **[VT40X]**
- It works with the kernel's `snd-usb-audio` driver (tried with Linux 7.3). The ALSA port is called `Valvetronix X _ CTRL`. **[VT40X]**
- The card number may change when you reconnect, so the program looks the port up by name. **[Untested]**
- A VT100X identifies the same way (`0944:0132`, "Valvetronix X"). **[Third party: pi-velvetronix]**
- The USB data does not say whether it is a VT20X, VT40X or VT100X. **[VT40X]** The protocol does not document a field that tells them apart either. **[Official]**

## What USB does not control

- **POWER LEVEL** is not stored in programs **[Official: manual]** and is not among the MIDI parameters **[Official: MIDI]**. It is the physical ceiling on loudness.
- **VOLUME** is part of the program, and affects power amp distortion. **[Official]** That is why a new tone can sound much louder than the previous one.

## What the panel does not show

| | On the panel | Over USB | Mark |
|---|---|---|---|
| Amp models | 11 | 20 | [Official] |
| Pedal 1 | 4 | 10 | [Official] |
| Pedal 2 | 4 | 7 | [Official] |
| Reverb | 4 | 4 | [Official] |
| Factory programs | 33 | 60 | [Official: manual] |
| User programs | 8 | 8 | [Official] |

- That makes 17 pedal types over USB, against 8 on the panel.
- USER A, B and C on the amp selector hold customised models. From the factory they are BOUTIQUE CL, BRIT 1959 and BOUTIQUE METAL. **[Official]**
- The protocol also allows customising the starting values of pedals and reverbs, in 4 data blocks (0 to 3). **[Official]** All 4 answer a read request. **[VT40X]**
- USB exposes parameters the panel does not have, such as delay tone and reverb pre-delay. **[Official]**
- VOX's MIDI document has no cabinet or speaker parameter separate from the amp model. **[Official: absence checked in document v1.0]** It does not say whether each model includes its own cabinet internally.

## Useful for practising

- **AUX IN** mixes in external music. The POWER LEVEL knob does not change its level in the headphones. **[Official]**
- The headphone output mutes the speaker. It has cabinet simulation, is taken before the power stage, and can be used for recording. The class A/AB switch does not affect it. **[Official]**
- **TAP** sets modulation speed and delay time to the song's tempo. Held for one second, it opens the tuner and bypasses the effects. **[Official]**
- Connect and disconnect the VFS5 footswitch with the amp off; doing it with the amp on can damage it. **[Official]**
- A factory reset erases user programs and anything customised over USB. **[Official]**
- Unsaved changes are lost when you change program or switch off. **[Official]**
