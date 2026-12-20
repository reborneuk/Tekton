# Tekton

> Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.

**Local 3D modelling, 3D printing and papercraft design.**

Tekton is a shape-based CAD application for makers who want to create practical models without an online account or a complicated parametric CAD workflow. It is an independently modified fork of [DabbleCAD 2.4.3](https://github.com/DJMcNewgent/DabbleCAD), created by DJMcNewgent.

## What you can do

- Build models from primitives, holes, groups, sketches and lofts.
- Position objects with distribution, point snapping, face alignment and local or world movement.
- Bend shapes, selectively fillet edges, hollow solids and conform artwork to surfaces.
- Split geometry, create silhouettes and work with editable shape scripts and history.
- Design card and paper boxes, lids and decorative shapes in the integrated Craft workspace; lay out cutting and scoring lines and export SVG sheets.
- Send suitable closed, straight-sided extruded 3D shapes to Craft as custom box outlines.
- Export models for 3D printing and send them to a configured slicer.
- Use the inherited laser, CNC, visual CNC and depth-map workspaces.

Editing is local. First-time dependency installation and optional depth-from-photo model downloads need an internet connection.

## Installation

The initial release target is Windows x64. Once a tested release is published, the Releases page will contain a setup executable and a portable ZIP. Windows may show an unknown-publisher warning for unsigned builds; verify the download before running it. Do not disable antivirus or system security.

### Run from source

Install [Node.js 24](https://nodejs.org/) and Git. Open a terminal inside the extracted or cloned source folder:

```sh
npm ci
npm start
```

See [RELEASING.md](RELEASING.md) for clean-build verification and packaging instructions. macOS, Linux and Android release builds have not been validated by the Tekton project.

## Current status

Version 1.79 is the first public-release candidate. Keep backups of important models. Complex imported meshes, selective fillets, conforming and some Craft outlines can require manual checking. Craft is not a general-purpose 3D mesh-unfolding engine. Inspect exported geometry and cut/score layouts before using them.

Laser and CNC workflows are inherited from DabbleCAD; inspect every toolpath and follow the manufacturer's safety procedures. Software is not a substitute for physical safety equipment.

## Credits and licence

Tekton is based on DabbleCAD 2.4.3 (upstream commit `8b362b865327783e2fa563308a3e085bcab24963`) by DJMcNewgent. The original project provides the foundation of the modeller and inherited workspaces. Tekton is independently maintained and is not represented as an official or endorsed DabbleCAD release.

Distributed under the Apache License, Version 2.0. See [LICENSE](LICENSE), [NOTICE](NOTICE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and [TEKTON-CHANGES.md](TEKTON-CHANGES.md) for attribution and modifications. The [upstream modification record](MODIFIED-FILES.md) lists the changed inherited files. Third-party dependencies retain their respective licences.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
