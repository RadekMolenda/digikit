/* core/dsp-link: the device object. The byte offsets of the trig mask and the release mask in the block frame are the device file's
 * ([digikit] link_trig_off, link_release_off) through build/gen/link-dt2.inc, which `patchkit gen` writes; 0 for a device without them.
 * Layout (words): trig offset, release offset (dl_trig_cfg of dsp-link.c). */
    .include "link-dt2.inc"
    .section .rodata
    .even
    .globl dl_trig_cfg
dl_trig_cfg:
    .long DL_TRIG_OFF, DL_RELEASE_OFF
