# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + Three.js frontend and Node.js + Socket.IO backend, as recommended and approved.

## Users

Friends playing together in a browser on desktop or mobile. A group creates a private room and shares its code.

## Product Purpose

A cooperative first-person 3D horror game where a group escapes a monster. A successful session lets players communicate through movement and sound, coordinate rescues, and reach an exit.

## Positioning

The monster hunts by sound and moves faster in darkness; survivors can halt it by aiming flashlights at it. Sound direction, shared healing, hiding, and environmental obstacles make cooperation central to escape.

## Operating Context

Players join a room by code. One player is randomly assigned the monster; the rest are survivors. Play happens in real time in a browser, with keyboard/mouse controls on PC and touch controls on mobile.

## Capabilities and Constraints

- Every survivor has a flashlight; batteries are collectible.
- Survivors can sprint faster than the monster on lit paths, vault over obstacles with a small chance of an ankle injury, and hide under beds or in movable/accessible hiding spots.
- An injured survivor needs a medkit, which can be self-used, shared by another survivor, or found in the map.
- The monster moves faster in darkness, sees directional sound cues from survivor noise, and makes creaking sounds to warn nearby survivors. A survivor flashlight beam stops the monster while aimed at it.
- Rooms need multiplayer synchronization and an in-game fullscreen control.
- A distinct extra collectible or environmental aid remains to be determined during implementation.

## Evidence on Hand

No existing game assets, map, or branding were supplied. Gameplay content and map props must be original prototype material, not presented as real-world evidence.

## Product Principles

- Cooperation changes the odds of survival.
- Sound and light are gameplay signals, not decoration.
- Injuries create team decisions rather than removing a player from play.
- Controls remain discoverable and usable on both desktop and touch screens.