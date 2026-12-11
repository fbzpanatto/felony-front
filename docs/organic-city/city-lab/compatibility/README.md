# City Lab fixed-fixture compatibility

The fixed `curved-corridor-physical-v1` capture accepts two reviewed source and replay bundle pairs. The original pair uses the archived logical curve. The successor pair uses the independently reviewed compatibility corridor model. Each pair must match in full. The other fixture inputs and both archived fixture manifests retain their original digest checks.

The successor `capture.json` records the actual curve model path and digest in `fixture.modelSource`, alongside the actual replay bundle digest. `sourceManifests` refer to the archived review manifests. `replay.matchesApprovedReplay` is a raw-byte comparison with the archived replay and remains false for the successor. The overview and seam PNGs match the archived images byte for byte. The rest of the parsed replay matches the archived record, including 16 draws, 896 triangles and the geometry eviction and rebuild. The archived City Lab preset, capture, README and seal keep their historical bytes.

The real Chrome 158 / Intel UHD WebGL2 CLI produced the [verification record](verification.json). Two disposable CLI tests rejected a changed model digest and altered compiled bundle bytes. The latter retained the approved model and exercised the original physical renderer before the pair check denied publication. The unit tests also reject both cross-pair combinations and accept each complete pair.

```sh
node --test tools/city-lab/capture.test.mjs
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json \
  node tools/city-lab/capture.mjs tools/city-lab/corridor.json /tmp/fg-city-lab-compatible
cmp /tmp/fg-city-lab-compatible/overview.png docs/organic-city/05-curved-corridor/physical/overview.png
cmp /tmp/fg-city-lab-compatible/seam.png docs/organic-city/05-curved-corridor/physical/seam.png
sha256sum -c docs/organic-city/city-lab/compatibility/source.sha256
```

The compatibility seal supersedes the executable City Lab script and test entries in the historical City Lab seal. The fixed preset and archived captures remain the reproduction controls.
