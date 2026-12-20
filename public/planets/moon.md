Moon surface texture: Solar System Scope, based on NASA elevation and imagery data.
Source: https://www.solarsystemscope.com/textures/download/8k_moon.jpg
License: https://creativecommons.org/licenses/by/4.0/ (CC BY 4.0).
Adaptation: JPEG recompression for web delivery at the original 8192 × 4096 resolution.

Lunar terrain: NASA LRO Lunar Orbiter Laser Altimeter (LOLA) LDEM_64 V3.1,
NASA Goddard Space Flight Center / LOLA Science Team. Public-domain elevation
measurements, planetocentric latitude and east-positive longitude in the
mean Earth/polar-axis frame, relative to the 1,737,400 m reference sphere.
Source: https://pds-geosciences.wustl.edu/missions/lro/lola.htm
The source grid is 23,040 × 11,520 at 64 pixels per degree (473.8 m at the
lunar equator). A lossless tiled mirror was used because the PDS server did
not respond to the download client. See lola/manifest.json for the pinned
mirror commit and SHA-256 of the reconstructed source raster.
The web build resamples the elevation measurements to six nested mesh
levels, with the finest spacing matching the source grid. Elevations are
interpolated at mesh vertices, rounded to whole metres, and stored in
independently compressed tiles including a one-sample halo. Geometry is
true scale, with outward normals derived from the measured slope. The
existing 8K photographic color map is reused at every level. Visual detail
at very low altitude is limited by the spatial resolutions of these datasets.
Build recipe: scripts/planets/build-lola-terrain.py.
