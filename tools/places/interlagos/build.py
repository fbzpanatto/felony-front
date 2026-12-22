"""Interlagos (Autódromo José Carlos Pace) pack for DESAFIO CIRCUITO.

Run lidar.py first (see its docstring), then:
  tools/places/.cache/venv/bin/python tools/places/interlagos/build.py
"""
import argparse
import gzip
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'shared'))
import road
import raster as rs
import features
import skyline
import barriers as bs
import track_scan as ts
from osm import FINISH_NODE, GRANDSTANDS, LAKE, START_NODE, Osm

CACHE = road.CACHE / 'interlagos'
OUTPUT = road.ROOT / 'public/assets/places/interlagos/v1'
OFFICIAL_LENGTH = 4309
NAMES = {'Pinherinho': 'Pinheirinho'}
TERRAIN_FACTOR = 4
SURFACE_FACTOR = 2
AREA_FACTOR = 4


def r2(a):
    return np.round(np.asarray(a, float), 2).tolist()


def nullable(a):
    return [None if not np.isfinite(v) else round(float(v), 2) for v in a]


def corner_ranges(osm, corners, loop_xy, frame_p, length, step):
    out = []
    for c in corners:
        a, b = (np.argmin(np.linalg.norm(frame_p - loop_xy[i], axis=1)) for i in c['nodes'])
        name = NAMES.get(c['name'], c['name'])
        if out and out[-1]['name'] == name and out[-1]['to'] == round(a * step, 1):
            out[-1]['to'] = round(b * step, 1)
            out[-1]['number'] = out[-1]['number'] or c['number']
            continue
        out.append(dict(name=name, number=c['number'], **{'from': round(a * step, 1), 'to': round(b * step, 1)}))
    return out


def stations(a, b, count, include_end=False):
    return np.arange(a, (b if b > a else b + count) + int(include_end)) % count


def kerbs(venue, masks, p, t, n, edge, pit, sign, step):
    s = np.arange(-.5, 2.5, ts.RAY)
    row, col = venue.index(p[:, None] + sign * n[:, None] * (edge[:, None] + s)[..., None])
    width = masks['kerb'][row, col].sum(axis=1) * ts.RAY
    flags = ts.circular(width >= .75, 7, np.median, True) > .5
    flags = ts.circular(ts.circular(flags, 9, np.max, True), 9, np.min, True)
    turn = np.einsum('ij,ij->i', np.roll(t, -1, 0) - np.roll(t, 1, 0), n) * sign
    turn = ts.gauss(turn / (2 * step), 3)
    flags |= ts.circular(turn > .011, 7, np.max, True)
    chainage = np.arange(len(p)) * step
    flags &= (chainage > 90) & (chainage < len(p) * step - 60)
    outer = p + sign * n * (edge + 1.65)[:, None]
    near_pit = ts.locate_samples(outer, *pit, False)[-1] < .6
    flags &= ~ts.circular(near_pit, 7, np.max, True)
    result = []
    outer_width = np.zeros(len(p))
    for a, b in ts.spans(flags, min_len=10):
        idx = stations(a, b, len(p), True)
        measured = width[idx][width[idx] >= .75]
        span_width = round(float(np.clip(np.median(measured), .95, 1.5)), 2) if len(measured) else 1.15
        outer_width[idx] = span_width
        result.append(dict(**{'from': round(a * step, 1), 'to': round(b * step, 1)}, width=span_width))
    return result, outer_width


def heights(venue, p, n, left, right, closed):
    centre = ts.sample_ground(venue, p)
    hl = ts.sample_ground(venue, p + n * (left - .8)[:, None])
    hr = ts.sample_ground(venue, p - n * (right - .8)[:, None])
    idx = np.arange(len(p))
    fill = [np.interp(idx, idx[np.isfinite(h)], h[np.isfinite(h)], period=len(p) if closed else None) for h in (centre, hl, hr)]
    centre, hl, hr = (ts.gauss(h, 2, closed) for h in fill)
    return centre, ts.gauss((hl - hr) / np.maximum(left + right - 1.6, 1), 3, closed)


def blend_pit_heights(pp, lane_n, pit_h, pit_camber, p, n, left, right, centre, camber):
    i, f, lateral, outside = ts.locate_samples(pp, p, n, left, right, True)
    i = i.astype(int)
    j = (i + 1) % len(p)
    ref_y = centre[i] + f * (centre[j] - centre[i])
    ref_slope = camber[i] + f * (camber[j] - camber[i])
    ref_y += lateral * ref_slope
    k = np.arange(len(pp))
    near_end = 1 - ts.ease(np.minimum(k, len(pp) - 1 - k) / 45)
    blend = near_end * (1 - ts.ease(np.maximum(outside, 0) / 4))
    ref_slope *= np.einsum('ij,ij->i', n[i], lane_n)
    return pit_h + blend * (ref_y - pit_h), pit_camber + blend * (ref_slope - pit_camber)


def check_line(name, p, q, closed, limit):
    advance = np.diff(np.vstack((p, p[0])) if closed else p, axis=0)
    run = np.diff(np.vstack((q, q[0])) if closed else q, axis=0)
    valid = np.isfinite(run).all(axis=1)
    road.check(np.all(np.einsum('ij,ij->i', advance[valid], run[valid]) > 0), f'{name} has no folded offsets')
    head = np.arctan2(run[:, 1], run[:, 0])
    turn = np.diff(np.r_[head, head[0]] if closed else head)
    turn = np.abs(np.degrees((turn + np.pi) % (2 * np.pi) - np.pi))
    peak = float(np.nanmax(turn))
    road.check(peak < limit, f'{name} has max turn {peak:.1f}° at sample {np.nanargmax(turn) + 1}')


def check_pack(track):
    p = np.asarray(track['centre']) * [1, -1]
    pp = np.asarray(track['pit']['centre']) * [1, -1]
    pn = ts.frame(pp, False)[1]
    pit = (pp, pn, np.array(track['pit']['left']), np.array(track['pit']['right']))
    step = track['step']
    road.check((track['length'], step, len(p), track['finish'], track['start'], track['altitude'])
               == (4300.34, 2.0002, 2150, 0, 60., 777.07), 'mapped lap stations and altitude preserved')
    joins = [track['pit'][k] for k in ('entry', 'exit')]
    cuts = np.isnan(np.array(track['walls']['left'], float))
    spans = ts.spans(cuts, min_len=1)
    road.check(len(spans) == 2 and all(cuts[round(s / step)] for s in joins)
               and np.isfinite(np.array(track['walls']['right'], float)).all(), 'one wall opening per pit join')
    check_pit_join(track, p, pit)
    for name, data, q, closed, width_range, margin, max_grade in (
        ('track', track, p, True, (8.9, 17.6), 4.15, .16),
        ('pit', track['pit'], pp, False, (4.65, 6.55), 2.25, .16),
    ):
        d = np.linalg.norm(np.diff(np.vstack((q, q[0])) if closed else q, axis=0), axis=1)
        y, left, right = (np.asarray(data[k]) for k in ('y', 'left', 'right'))
        grade = np.abs(np.diff(np.r_[y, y[0]] if closed else y)) / d
        width = left + right
        road.check(d.min() > 1.65 and d.max() < 2.4, f'{name} sample spacing {d.min():.2f}–{d.max():.2f} m')
        road.check(width.min() >= width_range[0] and width.max() <= width_range[1] and min(left.min(), right.min()) >= margin,
                   f'{name} width {width.min():.2f}–{width.max():.2f} m')
        road.check(grade.max() < max_grade and np.max(np.abs(data['camber'])) < .18,
                   f'{name} grade {grade.max():.1%} and cross slope {np.max(np.abs(data["camber"])):.1%}')
        check_line(f'{name} centre', q, q, closed, 10)
        n = ts.frame(q, closed)[1]
        for side, sign, edge in (('left', 1, left), ('right', -1, right)):
            edge_p = q + sign * n * edge[:, None]
            check_line(f'{name} {side} edge', q, edge_p, closed, 10)
            edge_y = y + sign * edge * np.asarray(data['camber'])
            run = np.linalg.norm(np.diff(np.vstack((edge_p, edge_p[0])) if closed else edge_p, axis=0), axis=1)
            edge_grade = np.abs(np.diff(np.r_[edge_y, edge_y[0]] if closed else edge_y)) / run
            road.check(edge_grade.max() < .16, f'{name} {side} edge grade {edge_grade.max():.1%}')
            if not closed:
                continue
            wall = np.array(track['walls'][side], float)
            g = q + sign * n * wall[:, None]
            check_line(f'{side} wall', q, g, closed, 12)
            mid = (g + np.roll(g, -1, axis=0)) / 2
            wall_points = np.vstack((g, mid))
            outside = ts.locate_samples(wall_points[np.isfinite(wall_points[:, 0])], *pit, False)[-1]
            road.check(outside.min() > .65, f'{side} wall clearance from pit {outside.min():.2f} m')
            kerb_clearance = []
            for span in track['kerbs'][side]:
                a, b = (round(span[k] / step) for k in ('from', 'to'))
                idx = stations(a, b, len(q), True)
                gap = (wall - edge)[idx] - span['width']
                kerb_clearance.extend(gap[np.isfinite(gap)])
            road.check(min(kerb_clearance, default=0) > .65, f'{side} kerbs separated from wall')


def check_pit_join(track, p, pit):
    pp, pn, pl, pr = pit
    n = ts.frame(p, True)[1]
    y, camber, left, right = (np.array(track[k]) for k in ('y', 'camber', 'left', 'right'))
    pit_y, pit_camber = (np.array(track['pit'][k]) for k in ('y', 'camber'))
    mismatch = []
    for edge in (-pr, np.zeros(len(pp)), pl):
        i, f, lateral, outside = ts.locate_samples(pp + pn * edge[:, None], p, n, left, right, True)
        i = i.astype(int)
        j = (i + 1) % len(p)
        road.check(max(outside[0], outside[-1]) < -.75, 'pit ends overlap main pavement')
        ref = y[i] + f * (y[j] - y[i]) + lateral * (camber[i] + f * (camber[j] - camber[i]))
        mismatch.extend(np.abs(ref - (pit_y + edge * pit_camber))[outside < .5])
    road.check(max(mismatch) < .13, f'pit join deck height mismatch {max(mismatch):.2f} m')


def rle(values):
    flat = values.ravel()
    cut = np.flatnonzero(np.diff(flat)) + 1
    starts = np.r_[0, cut]
    lengths = np.diff(np.r_[starts, len(flat)])
    return np.column_stack([flat[starts], lengths]).ravel().tolist()


def surface_map(venue, osm, anchor):
    classes = venue.surface()
    small = rs.majority(classes[::SURFACE_FACTOR, ::SURFACE_FACTOR])
    image = Image.fromarray(small)
    cell = venue.cell * SURFACE_FACTOR
    lake = osm.outline(LAKE)
    ImageDraw.Draw(image).polygon([((x - venue.x) / cell, (venue.y - y) / cell) for x, y in lake], fill=rs.WATER)
    small = np.asarray(image)
    return dict(x=round(venue.x - anchor[0], 2), z=round(anchor[1] - venue.y, 2), cell=cell,
                cols=small.shape[1], rows=small.shape[0], runs=rle(small))


def terrain_grid(raster, factor, anchor, base):
    grid = rs.fill_holes(rs.downsample(raster.ground, factor))
    road.check(not rs.spikes(grid, 12.).any(), f'terrain spikes in {raster.cell * factor} m grid')
    return dict(x=round(raster.x - anchor[0], 2), z=round(anchor[1] - raster.y, 2), cell=raster.cell * factor,
                cols=grid.shape[1], rows=grid.shape[0], dm=np.round((grid - base) * 10).astype(int).ravel().tolist())


def stands(osm, venue, anchor, base):
    out = []
    for way in GRANDSTANDS:
        ring = osm.outline(way)
        image = Image.new('1', (venue.cols, venue.rows))
        ImageDraw.Draw(image).polygon([((x - venue.x) / venue.cell, (venue.y - y) / venue.cell) for x, y in ring], fill=1)
        inside = np.asarray(image) & np.isfinite(venue.height)
        height = float(np.percentile(venue.height[inside], 95))
        ground = float(np.nanmedian(venue.ground[np.asarray(image)]))
        assert 3 < height < 40, (way, height)
        out.append(dict(osm=way, height=round(height, 2), y=round(ground - base, 2),
                        ring=[[round(x - anchor[0], 2), round(anchor[1] - y, 2)] for x, y in ring[:-1]]))
    return out


def build(fetch):
    for name in ('raster-venue.npz', 'raster-area.npz', 'lidar.json'):
        if not (CACHE / name).exists():
            sys.exit(f'missing {name}: run tools/places/interlagos/lidar.py first')
    osm = Osm(CACHE, fetch)
    venue, area = rs.Raster(CACHE / 'raster-venue.npz'), rs.Raster(CACHE / 'raster-area.npz')
    masks = venue.masks()

    ids, corners = osm.loop()
    loop_xy = osm.utm(ids)
    area2 = np.sum(loop_xy[:-1, 0] * loop_xy[1:, 1] - loop_xy[1:, 0] * loop_xy[:-1, 1]) / 2
    ts_finish, ts_start = osm.utm([FINISH_NODE])[0], osm.utm([START_NODE])[0]
    length, _, p, _, n = ts.closed_frame(loop_xy, ts_finish)
    road.check(abs(length - OFFICIAL_LENGTH) < 25, f'loop {length:.1f} m vs official {OFFICIAL_LENGTH} m')
    road.check(area2 > 0, 'race direction is anticlockwise')
    step = length / len(p)
    p, left, right = ts.fit_edges(venue, masks, p, n, True)
    t, n = ts.frame(p, True)
    width = left + right
    road.check(width.min() > 8 and width.max() < 28, f'track width {width.min():.1f}-{width.max():.1f} m')
    centre, camber = heights(venue, p, n, left, right, True)
    base = float(centre[0])
    rise = centre.max() - centre.min()
    road.check(38 < rise < 48, f'elevation range {rise:.1f} m (LiDAR ground)')
    grade = np.abs(np.diff(np.r_[centre, centre[0]])) / step
    road.check(grade.max() < .15, f'max grade {grade.max():.1%}')
    road.check(np.abs(camber).max() < .18, f'max cross slope {np.abs(camber).max():.1%}')

    start = float(np.argmin(np.linalg.norm(p - ts_start, axis=1)) * step)
    road.check(0 < start < 200, f'start line {start:.1f} m after the finish line (Interlagos has them apart)')

    pit_xy = osm.utm(osm.pit_lane())
    _, pp, _, pn = ts.open_frame(pit_xy)
    pp, pl, pr = ts.fit_edges(venue, masks, pp, pn, False)
    _, pn = ts.frame(pp, False)
    pit_h, pit_camber = heights(venue, pp, pn, pl, pr, False)
    pit_h, pit_camber = blend_pit_heights(pp, pn, pit_h, pit_camber, p, n, left, right, centre, camber)
    joins = [float(np.argmin(np.linalg.norm(p - q, axis=1)) * step) for q in (pit_xy[0], pit_xy[-1])]
    pit = (pp, pn, pl, pr)
    kerbs_left, kl = kerbs(venue, masks, p, t, n, left, pit, 1, step)
    kerbs_right, kr = kerbs(venue, masks, p, t, n, right, pit, -1, step)
    wall_left, seen_left = bs.barriers(venue, p, n, left, kl, 1, pit, joins, step)
    wall_right, seen_right = bs.barriers(venue, p, n, right, kr, -1, pit, joins, step)
    road.check(seen_left > .3 and seen_right > .45, f'barrier seen on {seen_left:.0%} left, {seen_right:.0%} right')
    fold = bs.folds(p, n, wall_left, 1) + bs.folds(p, n, wall_right, -1)
    road.check(fold == 0 or print(bs.fold_report(p, n, wall_left, wall_right, left, right)), f'{fold} folded barrier segments')
    openings = int(np.isnan(wall_left).sum() + np.isnan(wall_right).sum())
    cuts = [(round(a * step), round(b * step)) for a, b in ts.spans(np.isnan(wall_left), min_len=1)]
    road.check(0 < openings * step < 450, f'barrier openings at {cuts}')
    top_left = top_right = np.ones(len(p))

    anchor = p[0]
    local = lambda q: np.column_stack([q[:, 0] - anchor[0], anchor[1] - q[:, 1]])
    track = dict(
        length=round(length, 2), step=round(step, 4), finish=0, start=round(start, 1), altitude=round(base, 2),
        centre=r2(local(p)), y=r2(centre - base), left=r2(left), right=r2(right), camber=np.round(camber, 4).tolist(),
        kerbs=dict(left=kerbs_left, right=kerbs_right),
        walls=dict(left=nullable(wall_left), right=nullable(wall_right),
                   leftTop=np.round(top_left, 1).tolist(), rightTop=np.round(top_right, 1).tolist()),
        corners=corner_ranges(osm, corners, loop_xy, p, length, step),
        pit=dict(centre=r2(local(pp)), y=r2(pit_h - base), left=r2(pl), right=r2(pr), camber=np.round(pit_camber, 4).tolist(),
                 entry=round(joins[0], 1), exit=round(joins[1], 1)),
        stands=stands(osm, venue, anchor, base))
    check_pack(track)
    reach = np.maximum(left, right) + 4

    def on_track(x, y):
        d = np.hypot(p[:, 0] - x, p[:, 1] - y)
        k = int(np.argmin(d))
        return d[k] < reach[k] or np.min(np.hypot(pp[:, 0] - x, pp[:, 1] - y)) < 9

    scenery = dict(trees=features.trees(venue, anchor, base, on_track),
                   buildings=features.buildings(osm, venue, anchor, base, set(GRANDSTANDS)))
    road.check(len(scenery['trees']) > 500, f"{len(scenery['trees'])} trees from the LiDAR canopy")
    covered = features.footprint_mask(venue, anchor, [b['ring'] for b in scenery['buildings'] + track['stands']])

    def near_track(x, z):
        return float(np.min(np.hypot(p[:, 0] - anchor[0] - x, p[:, 1] - anchor[1] + z) - np.maximum(left, right))) < 70

    scenery['buildings'] += features.lidar_blocks(venue, anchor, base, covered, near_track)
    road.check(len(scenery['buildings']) > 20, f"{len(scenery['buildings'])} OSM buildings with LiDAR heights")
    scenery['city'] = skyline.build(CACHE, area, venue, anchor, base, osm, fetch)
    bridge = [osm.utm(osm.ways[k]['nodes']) for k in (243399137, 189535484, 189535482)]
    road.check(np.allclose(bridge[0][-1], bridge[1][0], rtol=0) and
               np.allclose(bridge[1][-1], bridge[2][-1], rtol=0), 'OSM straight footbridge joins both stairways')
    scenery['footbridge'] = r2(local(np.array([bridge[0][0], bridge[1][0], bridge[1][-1], bridge[2][0]])))
    terrain = dict(venue=terrain_grid(venue, TERRAIN_FACTOR, anchor, base), area=terrain_grid(area, AREA_FACTOR, anchor, base))
    surface = surface_map(venue, osm, anchor)

    files = {'track.json': road.dump(track), 'terrain.json': road.dump(terrain), 'surface.json': road.dump(surface), 'scenery.json': road.dump(scenery)}
    sizes = {k: len(gzip.compress(v, mtime=0)) for k, v in files.items()}
    road.check(sum(sizes.values()) < 1_500_000, f'gzip {sizes} total {sum(sizes.values())} bytes')
    lidar = json.loads((CACHE / 'lidar.json').read_bytes())
    manifest = dict(
        version=1, place='Autódromo José Carlos Pace (Interlagos), São Paulo', projection='UTM 23S (SIRGAS 2000)',
        anchor=dict(east=r2(anchor[0]), north=r2(anchor[1]), altitude=round(base, 2), node=FINISH_NODE),
        credits=['© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright',
                 'Mapzen Terrain Tiles, AWS Open Data https://registry.opendata.aws/terrain-tiles/',
                 'Prefeitura de São Paulo, GeoSampa, LiDAR survey 2017 (M3DC), GPL-3.0 https://registry.opendata.aws/pmsp-lidar/'],
        sources=osm.sources + lidar['sources'],
        interpretation='Faired OSM centreline and pit line (1:1 mapped chainage), locally centred within the '
                       '2017 LiDAR asphalt. Edges inferred through pit joins. Kerbs follow surveyed markings and '
                       'inferred apex extensions, clear of the pit carriageway. Barriers connect surveyed returns '
                       'with curves outside the kerbs and pit carriageway. Heights, cross slope, surfaces and '
                       'grandstand heights use LiDAR. OSM tower centres and heights (3.1 m per level where inferred) on '
                       'Mapzen relief. Neighbourhood massing and canopies sampled from LiDAR. Additional skyline infill, '
                       'temporary stands, bridge, facade and roof details are artistic interpretations. Kart track omitted.',
        sha256={**{str(q.relative_to(road.CACHE)): hashlib.sha256(q.read_bytes()).hexdigest() for q in osm.paths},
                **lidar['sha256']}, gzipBytes=sizes)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, body in files.items():
        (OUTPUT / name).write_bytes(body)
    (OUTPUT / 'manifest.json').write_bytes(road.dump(manifest))
    print(f'{length:.1f} m, width {np.median(width):.1f} m median, rise {rise:.1f} m, '
          f'{len(track["corners"])} corners, kerbs L{len(track["kerbs"]["left"])} R{len(track["kerbs"]["right"])}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true')
    build(parser.parse_args().fetch)
