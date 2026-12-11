# Vehicle session handoff

## Reference-image workflow

For a vehicle enrolled in this workflow, the coordinator assigns the project agents `vehicle-modeler` and `vehicle-visual-reviewer` the same reference set and vehicle ID. Iterate through proportions and finishing, then submit one revision for human approval. Record any intermediate approvals the user requests.

1. **Proportions.** Capture the existing production rig before editing. Match the reference cameras and present paired views at a common framing with neutral paint. Compare wheel centers and diameter, overhangs, roofline, glass outline, hood, tail and plan width. The reviewer sends discrepancies to the modeler and inspects revised captures. Use the best candidate as the basis for finishing.
2. **Finished vehicle.** Iterate on surfaces, panel cuts, wheels, lamps, bumpers, materials and integration. Compare all supplied views and capture the vehicle in the running game from the isometric camera, driving and on foot. Check selectable paint, moving wheels and working lights. Submit that revision for final human approval.

Match the supplied shape and identifying features. Paint may vary. Infer minor hidden details. Ask for another view when uncertainty would change the silhouette or a defining part. Preserve aspect ratio and report camera mismatch. If successive corrections stop improving the comparison, show the best revision and the unresolved difference for direction. Record evidence for both passes and tie the human decision to the submitted revision.

## Resume

1. Read the applicable repository instructions, the [fleet row](README.md) and the selected vehicle record. Read its current handoff, approval decisions and linked current-stage evidence. Open relevant sections of the [visual standard](visual-standard.md), `car-rig` and its references as needed. Leave unrelated vehicle histories unopened.
2. Check `git status --short` and the scoped diff or evidence fingerprint. Confirm the vehicle ID, reference version, and revision before using old results. If the source changed, record which evidence needs revalidation.
3. Follow the record's exact next action within the latest human authorization. If there is no record, verify the identifier and scope, then copy the [template](vehicle-template.md) to `vehicles/<id>.md`. A pending approval limits work to the current stage and authorized review preparation.

## Record a stage boundary or handoff

1. Update the record before ending or handing off a session, when preparing for compaction, and at each stage boundary. Keep the current summary first. Record completed work, file changes, actual commands and outcomes, pending defects, evidence links, revision, and the next authorized action. Mark checks as passed, failed, blocked or not run with enough context to repeat them.
2. Use `In progress`, `Awaiting review`, `Changes requested` or `Approved` for the active stage. Keep the date, human reviewer or role, explicit decision and its source, scope, evidence IDs and reviewed revision in the stage ledger. Quote the decisive wording when the source is a chat. A general compliment, an ambiguous approval, automated checks and agent judgment leave the gate open. Partial approvals cover only the parts named by the reviewer.
3. For four-stage records, advance one stage only after the human explicitly approves the active stage and the next work is authorized. For reference-image records, follow the approval schedule recorded for the vehicle. The final gate remains `Approved` when production is complete. If later work invalidates approved evidence, retain the historical decision and reopen the earliest affected gate for review. Update the tracker row when the current stage or status changes.
4. Never infer human approval from silence, elapsed time, a successful test, an agent recommendation, a filename such as `accepted`, or a generic instruction to continue. Preserve approved decisions and rejected approaches across sessions. When the currently authorized stage is complete, update the record and evidence, then stop. Stage approval alone does not authorize later-stage implementation.

## Preserve visual evidence

- Use stable, versioned capture paths under `evidence/<id>/<capture-id>/` or immutable artifact URLs with a checksum. Record approval against exact evidence IDs. Use a new capture ID for revisions. Preserve approved and rejected comparisons with their original metadata. Scratch paths, ignored output and mutable links can help locate evidence during a session.
- Record the exact source commit and dirty state, artifact checksum when external, and the reference model/year/trim, source image URL or repository file, and image version or hash. For dirty work, record the base and a scoped source or build fingerprint. Retain the source revision alongside approved evidence so another checkout can rebuild it. A fingerprint identifies a snapshot but cannot restore its contents. Leave commits to the human unless authorized.
- Record the capture command or in-game setup, view name, projection, position, target or orientation, FOV, and viewport. Include renderer/backend and version, tone mapping, exposure, environment and lighting, shadows, quality, paint, livery, steering and lamp state as applicable. Record crop, calibration or alignment for derived comparisons. Mark missing metadata as unknown.
- For metrics, name the counting method and scope. Keep vehicle-only measurements, full bench scene measurements and in-game costs identifiable.
- Keep external photographs and composites containing them out of Git unless redistribution rights are recorded. Preserve exact URLs, input hashes, calibration and transformation metadata instead. Store project-owned renders and their checksum manifest in the versionable evidence directory; never substitute ignored outputs for durable evidence.

## Skill synchronization

The authoritative skill and references live in `.agents/skills/car-rig/`. Claude's `SKILL.md` and reference files are relative symbolic links to those files. Edit the canonical files only. The canonical skill retains the more recent Claude modeling, performance and quality guidance; supplementary new-car measurements preserve the older Codex-specific construction guidance. Run `node tools/vehicle-production/validate.cjs` after any workflow change. A platform that does not materialize Git symlinks must read the canonical path from `CLAUDE.md`; do not replace links with independently edited copies.
