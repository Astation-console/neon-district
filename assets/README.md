# Character asset

Place the uploaded Jason Duval GLB file in this folder with the exact name:

`jason-duval.glb`

Expected path: `assets/jason-duval.glb`

The model file supplied in chat is rigged (one skin and a ValveBiped bone hierarchy) but contains **no baked animation clips**. The game code therefore drives its arm, leg, spine and head bones procedurally for idle/walk/run motion.

Until the GLB is present at the path above, the game keeps its fallback character.
