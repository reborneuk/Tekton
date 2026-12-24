This is a modified distribution of DabbleCAD 2.4.3. The notes below describe changes made by the Tekton project. Original copyright, licence, and notices are retained.

Tekton v1.00 (package version 1.0.0)
Based on DabbleCAD 2.4.3, commit 8b362b865327783e2fa563308a3e085bcab24963, by DJMcNewgent. Apache-2.0.
Modified files: electron/main.js, package.json, package-lock.json, electron-builder.json, src/renderer/app.js, src/renderer/index.html, src/renderer/ui/dialogs.js.
Application identity, independent data directory, branding, disabled upstream updates. No geometry changes. Original licence and notices remain in place.

Tekton v1.01 (package version 1.0.1)
Remember native import, project and export folders in Tekton settings. Shared multi-format import folder. Silent exports unchanged.

Tekton v1.02 (package version 1.0.2)
Shift-click viewport dimension labels to latch proportional numerical scaling. Existing setSize, anchors, drag behaviour and inspector unchanged.

Tekton v1.03 (package version 1.0.3)
Midpoint handles resize symmetrically; click to enter centred dimensions. Shift combines uniform scaling with centre anchoring. Alt-click dimension labels for centred numerical resizing.

Tekton v1.03a: midpoint handles follow adjacent dimension axis; centred drag uses relative displacement.

Tekton v1.04: distribute unlocked objects on workplane X/Y/Z by equal gaps, equal centres or fixed gap.

Tekton v1.04a: compact distribution icon controls and draggable remembered modal position.

## v1.05
- Snap to Point: single movable selection, workplane-relative bounds anchors, non-mutating ghost, exact surface translation and one commit.
- Distribute toolbar: three filled vertical dots.
- Automated simulated snap tests and existing distribution/scaling regressions passed; Electron visual testing pending.

## v1.06
- Optional surface-normal rotation in Snap to Point, pivoting around the selected workplane bounding-box anchor. Top uses negative workplane Z; centre/bottom use positive Z. Off by default.
- Restore toolbar labels for Distribute and Snap to Point.
- Repair snap test harness class method parsing.

## v1.06a
- Constrain Snap to Point roll using projected workplane vertical; horizontal fallback and near-pole blend. Cruise unchanged.
- Simulated orientation and existing snap/scaling/distribution tests pass; Electron pending.

## v1.07
- Pick Face uses connected flat region area centroid and opposing normals; existing snap modes unchanged. Embedding deferred.

- v1.08: Pick Face embedding via perimeter vertex and edge midpoint ray samples; optional extra inset; reject missing target intersections.

## v1.09 — Interactive Bend
- Dedicated labelled toolbar button, compact X/Y/Z controls, slider and numeric input, reset, draggable remembered modal.
- Preview uses a cached subdivided original mesh; document unchanged until Apply. Cancel restores original visibility. Existing X/Y bend formula and twist/taper preserved; Z bends towards X. Existing ±350° range and thickness safety clamp retained.
- Automated geometry regression passed; Electron interaction not tested.

- v1.09a: Bend uses object-local orientation, defaults to longest local axis, preserves centreline and clamps both bend signs for thick shapes. Midpoint remains stationary.

- v1.09b: Bend preview permits viewport navigation and blocks other pointer editing; restores handlers on close. No deformation changes.

## v1.10
Selective fillet stage one: feature-edge detection and viewport selection, no geometry modification. Default 25-degree dihedral threshold; individual mesh segments only. Escape/Done exits. Existing rounding unchanged.

## v1.10a
Connected feature-edge selection, default 30 degree turn tolerance, stop at branches; changing selection settings clears selection. Geometry unchanged.

## v1.11
Experimental selective near-right-angle fillet cutter and integrated floating panel. Curved segment cuts are provisional; live kernel and Electron testing outstanding.

## v1.12 – Open-bottom Hollow
- Bottom treatment: closed (default), one/two drains, or open bottom. Open bottom extends the lowest Z footprint before inward offset, then subtracts the cavity from the original solid. Requires a closed solid with a usable base. Existing drain and closed paths retained.
- Drain radius remains visible but is ignored in open-bottom mode. Geometry smoke checks added for box, cylinder and irregular joined footprint; actual kernel tests require installed application dependencies. Mock routing and cleanup test passed.

## v1.13
- Hollow: Tube mode extends both end footprints before erosion, checks through-cavity connectivity, and subtracts from the unchanged exterior. Existing modes retained. Mock tests passed; real kernel tests pending.

## v1.13a
Tube only: inset the mid-height XY section and extrude a constant cutter beyond both ends. Other hollow modes unchanged. Mock regression tests passed; real kernel not run.

## v1.14
Angle-aware convex fillet cutter; unchanged right-angle profile and selection. Profile and edge tests pass; live Manifold Boolean unverified.

## v1.15
Face alignment: connected planar region, projected bounds, tangent-only ghost preview and single commit. Existing align/distribute and snap algorithms unchanged. Numerical tests: 96 combinations; desktop runtime not tested.

## v1.16 – Surface Conform (experimental)
New isolated directional relief tool. Flat extruded artwork is sliced to recover its outline; upward-facing target triangles form a projection envelope, then a directional band is clipped to the outline. Raised, negative engraved and separate inlaid modes; explicit preview and one-step undo. Depth is along the projection axis, not surface-normal thickness. Complex surfaces and actual Manifold execution remain unverified. Prism topology/volume tests and syntax checks passed.

## v1.17
Selective fillet retains group children and stores evaluated mesh in group params. Ungroup/Edit parts restores original construction and removes selective fillet; no automatic replay.

### v1.17a
Store group-local selective fillet cutters and attempt to transfer them to direct positive components on ungroup. Legacy fillets and nested groups cannot be transferred. Remember radius, follow and tolerance in local storage. Existing panel position storage retained. Geometry kernel and desktop testing pending.

## v1.18
- Surface Conform: raised mode no longer converts target to solid; projected cap union fallback for invalid artwork; partial coverage permitted; whole-target overlay and more specific errors.
- Existing prism and face alignment numerical tests pass. Actual Manifold and desktop operation untested. Projection still follows highest facing surface, including recessed surfaces visible through openings.

### v1.18a
- Surface Conform retains original artwork in the relief local frame; Restore Original Profile uses current transform and appearance. Original mesh payloads participate in document serialisation and cloning. Inlay restoration leaves the target recess intact.

### v1.18b – Interactive Surface Conform
Artwork transforms remain temporary until Apply; moving artwork invalidates the preview while retaining the target. Cancel restores the entry matrix. Shift-click picks a target behind artwork. Standard gizmo transform completion remains unchanged outside Conform. Projection and profile restoration algorithms unchanged. Dependency-free interaction tests exercise actual editor methods with stand-ins; Electron interaction not tested.

## v1.18c
Surface Conform automatically chooses the side nearest the artwork centre along the projection axis; Reverse direction overrides it. A proper rotation preserves world-space handedness.

## v1.19
- Single-click Silhouette: flat XY artwork backing, filled enclosed holes, 2 mm thickness, separate object directly below source.

## v1.19a
- Interactive silhouette detail slider; morphological closing, filled holes, independent 2 mm backing, temporary preview and remembered settings.

## v1.20
- Bend ±360 degrees; remove matching end caps and weld seam; reject incompatible end boundaries or excessive thickness.

## v1.20a
- Bend: retain exact seam welding; fallback to split, bend and Boolean union with a small seam overlap. Validate closed topology and loop formation. Actual kernel integration remains to be tested.

## v1.21
- GLB/glTF import retains vertex RGB multiplied by material base colour; explicit metre, millimetre and legacy fit options.
- Separate Shells preserves original per-corner colours for coloured meshes; existing native serialization reused.
- Source-level tests on both supplied electronics GLBs pass; desktop rendering and full loader integration remain untested.

## v1.22
Create Rim: horizontal inner cap loop, adjustable thickness, height and clearance; independent mesh. Desktop/kernel validation pending.

## v1.22a
- Create Rim uses a horizontal triangle cross-section at the clicked inside-wall Z, selecting the nearest cavity contour. Existing rim generation and dimensions unchanged.
- Tested stepped, tapered and disconnected cavity contours; desktop and solid kernel pending.

### v1.22b
Create Rim accepts external contours automatically and offsets outwards; internal offsets unchanged.

- v1.22c: Create Rim adds solid profile mode, retaining automatic contour selection and clearance.

- v1.22d: Replace Create Rim profile dropdown with labelled radio buttons; geometry unchanged.

## v1.23
- Move seven specialist tools to Custom sidebar and model context menu; retain existing actions and selection rules. Keep Distribute and standard toolbar tools.

## v1.23a
- Nest Custom inside the shared tab header; keep three compact equal-width tabs.

## v1.24
- Navigation preference for view-relative or fixed workplane arrow nudges. Ctrl elevation and Shift multiplier unchanged.

## v1.25
- Meld creates an independent baked mesh copy, retaining original objects. Toolbar and context menu.

## v1.26
- Send to open project tabs or a named new tab; append fresh node IDs and retain destination Undo. No background disk writes.

## v1.27
Rim: principal-axis sections, automatic internal-contour preference and manual axis selection. Angled sections not yet supported.

## v1.27a
- Create Rim: profile and axis radio buttons; geometry unchanged.

## v1.28
- Per-project grid visibility and label, quick toggle, legacy defaults. Snap and frame maths unchanged.

## v1.28a
- Fillet picking uses original projected feature edges without requiring a pointer surface hit; retains occlusion checks. Cutter geometry unchanged.

## v1.28b
- Miter adjoining selected fillet cutters sharing a face and matching angle; retain original path for ambiguous or short junctions.

## v1.28c
- Matched fillet junction caps terminate on their common bisector rather than retaining axial overlap. Unmatched edges retain existing extensions.

## v1.28d
Closed planar right-angle fillet loops use a continuous welded cutter; unsupported or collapsed loops retain the existing path.

## v1.29
- Added Script workspace with restricted command parser, file open/save, example, validation and native editable object generation into the current design.
- Parser tests: `node tools/test-script.mjs`. Full Electron build and geometry integration require local testing.

## v1.30 – Group & Bundle Naming
- Small editable name field under the inspector heading; independent project-local counters saved with the design.
- Legacy unnamed groups and bundles receive sequential names. Existing names and duplicates are preserved. Undo does not rewind the allocation counter.
- Script-generated groups use the same naming path; no script syntax or geometry changes.

Tekton v1.31: retain Group/Bundle names when extending one same-category container with loose shapes. Multiple or mixed containers get a new name; explicit Edit parts names take precedence. Geometry unchanged.

## v1.32 – Optional Script Names
GROUP ALL and BUNDLE ALL accept optional quoted names. Unnamed containers use existing project counters and name retention.

## v1.33
- Drop a single .tks file into any workspace to open it in Script; no automatic generation. Confirm replacement of modified scripts.

## v1.34
- Script capacity: 10,000 objects including groups, 2 MiB UTF-8, confirmation above 1,000 objects. File loading uses the same size limit.
- Parser and mocked generation/drop tests passed; live Electron performance untested.

## v1.35
Script SHAPE catalogue-id "Name" uses native catalogue presets and default dimensions. Interactive-only entries and starters excluded. SIZE and PARAM deferred.

## v1.36
- Script SIZE and PARAM commands, native parameter reference. Existing primitive syntax unchanged.

## v1.37
Script BEND and HOLLOW use existing mesh operations; one operation per individual shape, transforms first.

## v1.38
Script-only Mirror, Fillet and Rim; parser and selector tests passed, live kernel integration untested.

## v1.39
- Script EXTRUDE creates editable native polygon sketches; validates simple outlines.

## v1.40
- Script CONFORM with named earlier target, world axis, depth, raised/engraved/inlaid and reverse. Reuses native conform and restore history.
- Parser and mocked routing regression tests passed; live kernel integration pending.

## v1.40 UI patch 01
- Shape catalogue uses two shrinkable columns at all viewport widths; empty state spans both. Existing category/search/reorder logic unchanged.
- Script reference and status selectable; Copy Reference includes collapsed native IDs and validator rules; Copy Errors copies current status. Clipboard fallback included.
- Documented parser limits and union/bundle colour behaviour; no parser or geometry changes.
- Nine existing script test suites passed under Node 22. Static catalogue CSS checks passed; live Electron and browser layout/clipboard checks outstanding.

## v1.79
- Send eligible closed prismatic 3D shapes to Craft to create a custom box outline.
- Publication preparation: package metadata, desktop About details, release configuration and test paths.


## v1.80–v2.00

- Assembly subsystem: locating pins, matched sockets, face-to-face transfer, matching-part preview, interlock patterns, star-shaped pins, linked scaling and magnet recesses.
- Fill and lasso splitting, with contour routing, smoothing and closure refinements.
- Custom tool tile placement, reordering and colour coding.
- Iris exchange, spool and full palette import, multicolour slicer exports, supported face-colour restoration.
- Surface texture geometry and minimum verified repeat-size search.
- Live contact/overlap indication; embedded non-printing reference image annotations, calibration and project history.
- Release integration: reference annotations preserved in inactive project transfer snapshots, packaged Iris bridge, version and release regression checks.
