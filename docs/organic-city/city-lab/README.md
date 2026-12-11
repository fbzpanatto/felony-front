# City Lab corridor capture

Capture the approved fixed corridor with the original WebGL2 scene and replay. Run from the repository root with Node 22+ and local Chrome. Choose a new output directory whose parent already exists.

```bash
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json \
  node tools/city-lab/capture.mjs tools/city-lab/corridor.json /tmp/fg-city-lab-corridor
node --test tools/city-lab/capture.test.mjs
sha256sum -c docs/organic-city/city-lab/source.sha256
```

The preset accepts `version` 1, fixture `curved-corridor-physical-v1`, and a unique selection from `overview` and `seam`. View selection controls the exported PNGs. The replay still checks the whole fixture, including eviction and rebuild. `capture.json` records the preset and exact input hashes, camera poses, actual browser and GPU, overview render counts and image comparisons. The output includes the original preset and full `webgl2.json` replay. The fixed fixture has `worldSeed` and `qualityPreset` set to `null`. The fixture draws at 11:00, 1240 × 760 and DPR 1 with direct rendering.

The [recorded capture manifest](capture.json) came from Intel UHD and Chrome 158. Two full captures produced identical output directories. A seam-only preset exported only the selected PNG and reproduced the same seam bytes. The [approved overview](../05-curved-corridor/physical/overview.png), [seam image](../05-curved-corridor/physical/seam.png) and [raw replay](../05-curved-corridor/physical/webgl2.json) matched byte for byte. Artifact comparisons are recorded on every run. Other GPU and driver combinations may render different pixels. The underlying replay supports `CHROME_BIN` and `FG_SWIFTSHADER=1`.

The overview and seam show continuous markings, asphalt and sidewalk boundaries. References 01 and 03 describe the integrated city appearance, 07 and 08 describe the planning context, 10 describes road sections and 11 distinguishes layout from chunk slicing. This capture covers the fixed detached strip. Occupied frontage and the game renderer's post-processing await an integrated visual milestone. The counts describe the fixture and carry no gameplay performance claim.
