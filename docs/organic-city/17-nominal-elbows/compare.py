import json
import math
import sys
from pathlib import Path

before, after = (json.loads(Path(path).read_text()) for path in sys.argv[1:3])
output = Path(sys.argv[3])
bend_start, bend_end = 440, 800
colors = ('#1269b5', '#d24533', '#15816b', '#7646bb')


def edge_point(section, layer, side):
    return tuple(section['p'][axis] + section[layer][side] * section['d'][axis] for axis in ('x', 'z'))


def headings(trace, edge):
    points = [edge_point(section, 'r', edge) for section in trace]
    return [math.atan2(b[1] - a[1], b[0] - a[0]) for a, b in zip(points, points[1:])]


def diff(a, b):
    return max(abs(x - y) for p, q in zip(a, b, strict=True)
               for layer in ('r', 'w') for x, y in zip(p[layer], q[layer], strict=True))


def metrics(curve, reference):
    trace = curve['trace']
    bend = trace[bend_start:bend_end + 1]
    width = [s['r'][1] - s['r'][0] for s in trace]
    radius = curve['radius']
    inner = [radius - s['r'][1] for s in bend]
    outer = [radius - s['r'][0] for s in bend]
    offset = [v for pair in curve['normalOffset'] for v in pair if v is not None]
    limits = lambda values: [min(values), max(values)]
    jumps = [[abs(math.degrees(math.remainder(b - a, math.tau))) for a, b in zip(h, h[1:])]
             for h in (headings(trace, 0), headings(trace, 1))]
    return {
        'corner': curve['corner'], 'location': curve['location'], 'mouth_width_m': [width[0], width[-1]],
        'width_range_m': limits(width), 'inner_radius_range_m': limits(inner),
        'outer_radius_range_m': limits(outer), 'sampled_walk_normal_range_m': limits(offset),
        'unmeasured_walk_normals': 2 * len(curve['normalOffset']) - len(offset),
        'sedan_clearance': curve['clearance'],
        'approach_width_drops': sum(a - b > 1e-8 for a, b in zip(width[:bend_start], width[1:bend_start + 1])),
        'max_approach_heading_step_deg': max(max(h[:bend_start - 1]) for h in jumps),
        'max_arc_join_heading_step_deg': max(max(h[bend_start - 1], h[bend_end - 1]) for h in jumps),
        'max_approach_mirror_m': diff(trace, trace[::-1]),
        'max_difference_to_reference_m': diff(trace, reference),
        'max_chunk_slice_endpoint_error_m': curve['seamError'],
        'chunk_slice_discontinuities': curve['discontinuities'],
        'canonical_asphalt_and_sidewalk_triangles': curve['triangles'],
    }


reference = after[0]['curves'][0]['trace']
summary = {}
for name, cases in (('before', before), ('after', after)):
    summary[name] = [{**{k: v for k, v in case.items() if k != 'curves'},
                      'curves': [metrics(c, cases[0]['curves'][0]['trace']) for c in case['curves']]} for case in cases]
for old, new in zip(before, after, strict=True):
    assert old['preserved'] == new['preserved'], 'Road graph, T, or parcel changed'
assert before[0]['physicalVersion'] != after[0]['physicalVersion']
assert len(reference) == 1241
for case in summary['after']:
    for curve in case['curves']:
        assert curve['max_difference_to_reference_m'] < 1e-8
        assert curve['max_approach_mirror_m'] < 1e-8
        assert curve['max_chunk_slice_endpoint_error_m'] < 1e-8
        assert curve['chunk_slice_discontinuities'] == 0
        assert curve['unmeasured_walk_normals'] == 0
        assert all(abs(v - 7.6) < 1e-8 for v in curve['mouth_width_m'])
        assert all(abs(v - 7.6) < 0.002 for v in curve['width_range_m'])
        assert all(entry['asphaltMisses'] == 0 and entry['nominalMargin'] > 0.47 for entry in curve['sedan_clearance'])
        assert curve['max_approach_heading_step_deg'] < 1e-6
        assert curve['max_arc_join_heading_step_deg'] < 1
        assert all(abs(v - 2.2) < 0.004 for v in curve['sampled_walk_normal_range_m'])
        assert max(abs(r - 18.8) for r in curve['outer_radius_range_m']) < 0.003
        assert max(abs(r - 11.2) for r in curve['inner_radius_range_m']) < 0.003
output.joinpath('comparison.json').write_text(json.dumps(summary, indent=2) + '\n')

svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="879" viewBox="0 0 1080 879">',
       '<rect width="1080" height="879" fill="#f5f7fa"/>',
       '<g font-family="sans-serif" fill="#182c40">']


def text(x, y, content, size=14, extra=''):
    svg.append(f'<text x="{x}" y="{y}" font-size="{size}" {extra}>{content}</text>')


def line(points, color, width=1, extra=''):
    encoded = ' '.join(f'{x:.3f},{y:.3f}' for x, y in points)
    svg.append(f'<polyline points="{encoded}" fill="none" stroke="{color}" stroke-width="{width}" {extra}/>')


text(48, 55, 'Organic City · normalized 90° curves', 31, 'font-weight="bold"')
text(48, 83, 'Default site · all four corners overlaid in the same local frame', 16)
for i, (cases, title) in enumerate(((before, 'Rejected · widened bends'), (after, 'Revised · nominal circular fillet'))):
    x0, y0, scale = 107 + i * 510, 469, 11.2
    text(x0 - 58, 132, title, 20, 'font-weight="bold"')
    for tick in (-5, 0, 5, 10, 15, 20, 25):
        x, y = x0 + tick * scale, y0 - tick * scale
        line([(x, y0 + 7 * scale), (x, y0 - 27 * scale)], '#dbe3ec')
        line([(x0 - 7 * scale, y), (x0 + 27 * scale, y)], '#dbe3ec')
        text(x - 7, y0 + 7 * scale + 18, tick, 11)
        text(x0 - 7 * scale - 25, y + 4, tick, 11)
    text(x0 + 247, y0 + 7 * scale + 35, 'local X (m)', 12)
    text(x0 - 92, y0 - 27 * scale - 6, 'local Z (m)', 12)
    to_px = lambda point: (x0 + point[0] * scale, y0 - point[1] * scale)
    line([to_px((s['p']['x'], s['p']['z'])) for s in cases[0]['curves'][0]['trace']],
         '#b3bdc8', 1, 'stroke-dasharray="4 3"')
    for layer in ('r', 'w'):
        for side in (0, 1):
            for k, curve in enumerate(cases[0]['curves']):
                line([to_px(edge_point(s, layer, side)) for s in curve['trace']], colors[k], 2.4 if layer == 'r' else 1.25,
                     f'stroke-dasharray="8 24" stroke-dashoffset="{k * 8}"')
for i, color in enumerate(colors):
    x = 47 + 108 * i
    line([(x, 593), (x + 22, 593)], color, 2.6)
    text(x + 29, 598, f'Corner {"ABCD"[i]}', 13)
text(530, 598, 'Thick · asphalt edge    Thin · outer sidewalk edge    Gray · centerline', 13)

text(48, 648, 'Carriageway width along the centerline', 19, 'font-weight="bold"')
bx, by, sx, sy = 94, 810, 19.6, 38
for w in (7.6, 8, 9, 10):
    y = by - (w - 7.6) * sy
    line([(bx, y), (bx + 45.57 * sx, y)], '#dbe3ec')
    text(58, y + 4, f'{w:g}', 12)
text(37, 696, 'm', 12)
arc_length = 15 * math.pi / 2
for station in (11, 11 + arc_length):
    x = bx + station * sx
    line([(x, by + 5), (x, by - 103)], '#b3bdc8', 1, 'stroke-dasharray="4 4"')
for cases, color, legend, x in ((before, '#a24166', 'Widened', 747), (after, '#08756b', 'Nominal', 871)):
    trace = cases[0]['curves'][0]['trace']
    distances = [0]
    for a, b in zip(trace, trace[1:]):
        distances.append(distances[-1] + math.hypot(b['p']['x'] - a['p']['x'], b['p']['z'] - a['p']['z']))
    line([(bx + d * sx, by - (s['r'][1] - s['r'][0] - 7.6) * sy) for d, s in zip(distances, trace)], color, 2.3)
    line([(x, 645), (x + 24, 645)], color, 2.3)
    text(x + 30, 650, legend, 13)
for station, label in ((0, '0'), (11, '11'), (21, '21'), (11 + arc_length, '34.6'), (22 + arc_length, '45.6')):
    text(bx + station * sx - 8, by + 25, label, 12)
text(445, 858, 'Centerline station from incoming mouth (m)', 14)
svg.append('</g></svg>')
output.joinpath('normalized-curves.svg').write_text('\n'.join(svg) + '\n')
