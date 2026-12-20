export const SCRIPT_RULES = `Numbers: decimal notation only (no exponent); -10000 to 10000 inclusive unless restricted below. Dimensions are mm, angles degrees.
BOX/WEDGE/SIZE: each dimension 0.1–10000. CYLINDER/CONE: radius and height 0.1–10000 (radius, not diameter). SPHERE: diameter 0.1–10000.
MOVE/ROTATE: each coordinate/angle -10000–10000. MOVE sets position, not a relative offset.
EXTRUDE: depth 0.1–10000; 3–512 XY points; no repeated points, self-crossing or zero area. Closing point may repeat the first.
LOFT: 1–64 integer steps; 2–64 profiles, each with 3–128 corresponding counter-clockwise points; stations increase by at least 0.001; points × steps × (profiles−1) ≤ 50000. PROFILE coordinates and stations -10000–10000. Finish with ENDLOFT.
BEND: -360–360 degrees. HOLLOW: wall 0.2–10000, integer resolution 16–200 (default 80), default CLOSED. FILLET: radius 0.1–10000; actual geometry may impose tighter limits.
RIM: thickness and height 0.1–10000, clearance 0–10000, world point coordinates -10000–10000. CONFORM: depth 0.1–100; requires uniquely named earlier top-level solid and solid artwork.
PARAM: use the native shape list for ranges and choices; numeric values also limited to ±10000. Text must be quoted, nonblank, 1–500 characters. Font: Sans or "Sans Bold". Choices are case-sensitive.
COLOUR: Red, Blue, Green, Yellow, White, Black, Grey, Orange, Purple or #RRGGBB (COLOR also accepted).
Create a shape first. Set SIZE, PARAM, MOVE and ROTATE before a modelling operation. Only one operation per shape (BEND 0 is a no-op). After BEND/HOLLOW/FILLET/MIRROR/RIM/CONFORM, only COLOUR/COLOR/HOLE/SOLID may modify that object. Mesh operations and fillet require individual solids; MIRROR requires an individual shape. New shape and grouping commands may follow.
Valid:
BOX "Plate" 40 20 3
MOVE 10 0 0
FILLET VERTICAL 2
COLOUR Blue
Invalid: MOVE after FILLET, or HOLLOW after FILLET.
GROUP ALL performs a boolean union/subtraction; the group defaults to the first solid colour. BUNDLE ALL keeps separate components and their colours. Both require at least two current top-level objects; optional name must be nonblank and quoted. Use GROUP for holes, BUNDLE for multicoloured assemblies. Ungroup to edit original parts.
ADJUST "Label" +/-X/Y/Z min max initial "Part name" ...: after BUNDLE ALL, defines a linear offset control in bundle-local millimetres. Initial must match the scripted gap and lie within min/max. Each quoted name selects all matching solid direct children. The author defines the datum and safe travel. Each target may belong to only one control. Example: ADJUST "Mounting clearance" +Z 0 5 0 "Nut" "Washer".\nLimits: 2 MiB UTF-8 script, 10000 created objects including groups and rims; generation asks for confirmation above 1000 objects. Parser acceptance does not guarantee valid mesh geometry.`;
