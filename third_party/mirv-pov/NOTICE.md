# Licensing and provenance notice

## Default license and mirv_pov exception

The repository is licensed under the AdvancedFX MIT license by default. The
`mirv_pov` feature implementation and its integration modifications are the
exception: they are licensed under GNU Affero General Public License version 3
only (`AGPL-3.0-only`). The exact source scope is defined in
`AfxHookSource2/MIRV_POV_LICENSE.md`. The root `LICENSE` explains the mixed
license scope; the full AGPL text is in `LICENSE-AGPL-3.0.txt`, with the
provenance copy preserved in `LICENSES/MulNX-AGPL-3.0.txt`.

A distributed `AfxHookSource2.dll` containing `mirv_pov` combines that feature
with other AfxHookSource2 code in one binary. That combined binary is conveyed
under `AGPL-3.0-only`. Separate AdvancedFX and third-party source material
retains its original license and notices.

## AdvancedFX

This repository is based on AdvancedFX:

- Project: https://github.com/advancedfx/advancedfx
- Copyright: Copyright (c) 2021 advancedfx.org and its contributors
- Original license: MIT
- Preserved license: `LICENSES/AdvancedFX-MIT.txt`

The MIT-licensed AdvancedFX material remains available under its original
license. Its inclusion in this fork does not remove its original copyright or
license notices.

## MulNX_CS2

The `mirv_pov` implementation, including Radar, SoundCircle, and related POV
integration, is distributed on the conservative basis that it may contain or
be based on material from MulNX_CS2. That feature scope is therefore treated
as covered by `AGPL-3.0-only`.

- Project: https://github.com/Co1Swet/MulNX_CS2
- Copyright: Copyright (C) 2026 Co1Swet
- License option selected by this fork: GNU Affero General Public License v3.0
- License source commit: `c4d521f0cff8ec0c62a7904d00495355bf83726c`

This fork is not endorsed, sponsored, or maintained by the MulNX_CS2 author.

## Corresponding source

For every binary release distributed by this fork, the complete corresponding
source is provided as a matching source archive on the same release page:

https://github.com/WangChuDi/advancedfx/releases

The source archive identifies the exact repository commit and recursive
submodule revisions used for the build. No fee is charged for source access.

## Modification notice

This is a modified version of AdvancedFX. The `mirv_pov` implementation,
including its Radar, SoundCircle, HUD, voice, scoreboard, feedback, radio, and
associated integration work, was modified and reorganized in 2026. Git history
records the detailed changes and their dates.

## FRAGFRAME modification (2026-12-13)
AfxHookSource2.dll is rebuilt from WangChuDi/advancedfx commit 1426798be891 (AFX_MIRV_POV_DIAGNOSTICS=ON, x64 Release, MSVC v143)
with one change: console command `mirv_pov_hud_color player|setting` (see fragframe-hud-color.patch).
`setting` removes only the `HUD--spec-override` class from the HUD root while POV is active so `cl_hud_color` applies;
the class is restored on `player` or when POV is disabled. Licensed under AGPL-3.0-only like the original.

## FRAGFRAME modification (2026-12-22)
Added console command `mirv_pov_killfeed_only <SteamID64|0>` (see fragframe-killfeed-only.patch): hides kill feed rows
in which the given player is not the attacker, victim or assister. Same licence and build options as above.

Added console command `mirv_fragframe_rain <coverage 0..1> [rain] [drying] | -1` (see fragframe-weapon-rain.patch): turns on the
game's own rain wetness for weapons and arms during local demo playback. Same licence and build options as above.

Applied on top of the patches above (see fragframe-scene.patch), same licence and build options:
- `mirv_fragframe_rain <coverage> [rain] [drying] [ripple] [frost 0|1] | -1`: two more parameters of the game's own weapon effect.
- `mirv_fragframe_motion <breathing> <strafe roll> <jumps> <weapon> <inertia> <weapon to camera> <recoil style> <recoil> <recoil to camera> | 0`:
  smooth view, weapon movement and recoil during local demo playback, computed from demo time (FragFrameMotion.cpp).
- `mirv_fragframe_avatar <SteamID64> "<jpg/png file>" | clear | debug 0|1`: uses a local picture file as the avatar of a player.

## FRAGFRAME modification (2026-12-23)
Added console command `mirv_fragframe_window <width> <height>` (see fragframe-window.patch, FragFrameWindow.cpp): resizes the game
window beyond the desktop size so clips can be larger than the screen. Same licence and build options as above.

Added console command `mirv_fragframe_snow <layers 0..6>` (see fragframe-snow.patch, FragFrameSnow.cpp): creates falling snow from
particle effects written by the app (app/snow.cjs) during local demo playback and moves them with the camera. Same licence and build
options as above.

Added environment variable `FRAGFRAME_ADDON` (see fragframe-workshop.patch): folders separated by `|` that are added to the game's
search paths, so a locally downloaded Steam Workshop map can be used during local demo playback. Same licence and build options as above.
