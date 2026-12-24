# Tekton

> Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.

**Plane to Plate.** Local 3D modelling, 3D printing and papercraft design.

Tekton is a shape-based CAD application for makers who want to create practical models without an online account or a complicated parametric CAD workflow. It is an independently modified fork of [DabbleCAD 2.4.3](https://github.com/DJMcNewgent/DabbleCAD), created by DJMcNewgent.

## What you can do

- Build models from primitives, holes, groups, sketches and lofts.
- Position objects with distribution, point snapping, face alignment and local or world movement.
- Bend shapes, selectively fillet edges, hollow solids and conform artwork to surfaces.
- Split geometry with a plane or a hand-drawn lasso, fill enclosed outlines and create silhouettes.
- Build multi-part assemblies with locating pins, matching sockets, transferable pin patterns, linked scaling and magnet recesses.
- See contact and overlap feedback while positioning objects.
- Import PNG or JPEG reference images, place them on a modelling plane, adjust opacity and calibrate using a known distance.
- Add raised or recessed surface textures, with a repeat-size search to help find a usable pattern.
- Work with editable shape scripts, persistent operation history and a rearrangeable, colour-coded Custom tools panel.
- Design card and paper boxes, lids and decorative shapes in the integrated Craft workspace; lay out cutting and scoring lines and export SVG sheets.
- Send suitable closed, straight-sided extruded 3D shapes to Craft as custom box outlines.
- Export multicolour 3MF models and send them to a configured slicer.
- Exchange coloured models with Iris (a separate local application) and import its full colour palette and four spool assignments.
- Use the inherited laser, CNC, visual CNC and depth-map workspaces.

Editing is local. First-time dependency installation and optional depth-from-photo model downloads need an internet connection.

## Installation

Windows x64 is the supported release target. Download the setup executable or portable ZIP from [Releases](https://github.com/reborneuk/Tekton/releases) when a tested release is available. Windows may show an unknown-publisher warning for unsigned builds; verify the download before running it. Do not disable antivirus or system security.



## A note about Iris

Throughout Tekton, you may notice references to Iris. This is a separate application I developed for painting, colouring and texturing 3D models, particularly for multicolour 3D printing.

As I use both applications in my own workflow, I've integrated some functionality to allow models and colour palettes to be transferred between them.

Iris is not included with Tekton and is entirely optional. You do not need Iris to use Tekton or its multicolour 3MF export functionality.



### Run from source

Install [Node.js 24](https://nodejs.org/) and Git. Open a terminal inside the extracted or cloned source folder:

```sh
npm ci
npm start
```

See [RELEASING.md](RELEASING.md) for clean-build verification and packaging instructions. macOS, Linux and Android release builds have not been validated by the Tekton project.

## Current status

Version 2.00 (package version 2.0.0) is the next major release candidate. Keep the prior version available until the candidate passes Windows desktop and packaged-app checks. Keep backups of important models. Complex imported meshes, selective fillets, conforming and some Craft outlines can require manual checking. Craft is not a general-purpose 3D mesh-unfolding engine. Contact detection can report approximate or unverified results for complex geometry; it is not a structural or printer-clearance guarantee. Iris is optional and its palette and spool assignments must be configured separately. Always verify filament mapping and printer settings in your slicer. Inspect exported geometry and cut/score layouts before using them.

Laser and CNC workflows are inherited from DabbleCAD; inspect every toolpath and follow the manufacturer's safety procedures. Software is not a substitute for physical safety equipment.

## Credits and licence

Tekton is based on DabbleCAD 2.4.3 (upstream commit `8b362b865327783e2fa563308a3e085bcab24963`) by DJMcNewgent. The original project provides the foundation of the modeller and inherited workspaces. Tekton is independently maintained and is not represented as an official or endorsed DabbleCAD release.

Distributed under the Apache License, Version 2.0. See [LICENSE](LICENSE), [NOTICE](NOTICE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and [TEKTON-CHANGES.md](TEKTON-CHANGES.md) for attribution and modifications. The [upstream modification record](MODIFIED-FILES.md) lists the changed inherited files. Third-party dependencies retain their respective licences.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
