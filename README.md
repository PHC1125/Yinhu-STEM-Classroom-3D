# Yinhu STEM Classroom — Interactive 3D Tour

Interactive real-time 3D walkthrough of **Yinhu STEM Classroom**, modeled in Blender 5.3.1 and baked with **25 Cycles OptiX additive HDR lightmap passes** covering **per-frame animated blinds** (`0%`, `25%`, `50%`, `75%`, `100%`) across Day/Night, individual hinged doors, and 4 interior light zones.

**[Launch Live 3D Tour on GitHub Pages](https://phc1125.github.io/Yinhu-STEM-Classroom-3D/)**

## Features
- **25-Pass Per-Frame Cycles OptiX GI**: Linear HDR WebP lightmaps baked across 5 blind animation keyframes (`0%`–`100%`) for both West and East windows in Daytime and Nighttime, plus individual doors and 4 interior light zones, blended continuously in real-time GLSL with AgX tone mapping
- **Animated Accordion Blinds (`Z` / `X` + `0–100%` Sliders)**: Watch the West (5-panel) and East (center-parting) pleated curtains smoothly glide along the ceiling track while raytraced sunlight and moonlight shafts sweep across the floor and desks
- **Individual Hinged Doors (`N` / `B`)**: Independently swing the Front-East and Back-East classroom doors open/closed around their real vertical hinges with accurate doorway daylight & night-corridor spill
- **Custom Smartboard Screen Image (`I` or Drag & Drop)**: Import any image (`PNG`, `JPG`, `WebP`, `GIF`, `SVG`) to display live on the classroom smartboard with `Contain` / `Cover` fit modes and instant reset
- **Day & Night Atmosphere (`T`) + 4 Light Zones (`7`–`0`, `L` All On/Off)**: Smooth crossfade between sunlit daylight and starry moonlit night sky, plus Front/Middle/Back ceiling louver rows and Board & Screen power
- **First-Person Navigation & Tools**: `WASD` / Arrow keys (`Shift` sprint), Click-drag or Double-click Pointer Lock look, `F` Walk/Free-Fly (`Q`/`E`), `C` Sit/Stand, `1`–`6` camera presets, live 2D Floorplan Minimap, `P` Auto Pan tour, `M` Shading modes, `K` PNG screenshot, `H` Hide HUD

## Local Development
```bash
npm install
npm run dev
```
