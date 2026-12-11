# Session handover

## Street city

The game always boots the generated street city with tile streaming, in development and production; the legacy city code is still in the tree but unreachable until it is deleted. `PoliceService` delegates to the street police engine. See [Street police engine](../docs/organic-city/README.md#street-police-engine) for behavior, disabled systems, and the soak command. See [World streaming](../docs/organic-city/README.md#world-streaming) for the tile streamer.
