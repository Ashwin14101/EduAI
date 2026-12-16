# Teacher avatars

Put a designed avatar here as `teacher.glb`, then build the frontend with:

```bash
NEXT_PUBLIC_AVATAR_URL=/avatars/teacher.glb npm --prefix frontend run build
```

The avatar's mouth, blinks, smile and head move with the teacher's voice when the model has the supported
blendshape names (for example `jawOpen`, `eyeBlinkLeft`, `eyeBlinkRight`, or VRoid's `Fcl_MTH_A`).
If the variable is unset or the file fails to load, the built-in figure is shown.

How to design one, and the full list of supported names: `docs/TRAINING_GUIDE.md`, section 6.
