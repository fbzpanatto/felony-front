import json

import numpy as np

import road

MAP_URL = 'https://api.openstreetmap.org/api/0.6/map.json?bbox={}'
# The API refuses boxes over 50 000 nodes, so the venue comes in four quarters.
QUARTERS = ['-46.704,-23.7125,-46.6965,-23.7035', '-46.6965,-23.7125,-46.689,-23.7035',
            '-46.704,-23.7035,-46.6965,-23.695', '-46.6965,-23.7035,-46.689,-23.695']
LINES_URL = 'https://api.openstreetmap.org/api/0.6/nodes.json?nodes=13826424125,13826424126'
CIRCUIT = 6781071
PIT_LANE = 33779109
SURFACE_AREA = 17956608
GRANDSTANDS = (138550780, 138420844, 138420848)
LAKE = 138417940
FINISH_NODE = 13826424126
START_NODE = 13826424125


class Osm:
    def __init__(self, cache, fetch):
        self.paths = []
        elements = []
        for box in QUARTERS:
            path = cache / f'osm/{box}.json'
            road.ensure(path, fetch, MAP_URL.format(box), None, road.validate_overpass)
            self.paths.append(path)
            elements += json.loads(path.read_bytes())['elements']
        lines = cache / 'osm/lines.json'
        road.ensure(lines, fetch, LINES_URL, None, road.validate_overpass)
        self.paths.append(lines)
        elements += json.loads(lines.read_bytes())['elements']
        self.nodes = {e['id']: (e['lat'], e['lon']) for e in elements if e['type'] == 'node'}
        self.ways = {e['id']: e for e in elements if e['type'] == 'way'}
        self.relations = {e['id']: e for e in elements if e['type'] == 'relation'}
        self.sources = [MAP_URL.format(b) for b in QUARTERS] + [LINES_URL]

    def utm(self, ids):
        ll = np.array([self.nodes[i] for i in ids])
        xy = np.column_stack(road.utm_forward(*ll.T))
        assert np.max(np.abs(np.column_stack(road.utm_inverse(*xy.T)) - ll)) < 1e-9
        return xy

    def loop(self):
        """Race-direction node chain of the circuit relation, with its named corners."""
        ids, corners = [], []
        for member in self.relations[CIRCUIT]['members']:
            if member['type'] != 'way' or member['role'] == 'pit_lane':
                continue
            way = self.ways[member['ref']]
            tags = way['tags']
            assert tags['highway'] == 'raceway' and tags.get('oneway') == 'yes' and tags.get('sport') == 'motor'
            part = way['nodes']
            assert not ids or ids[-1] == part[0], member['ref']
            first = max(len(ids) - 1, 0)
            ids.extend(part[1:] if ids else part)
            if 'name' in tags:
                corners.append(dict(name=tags['name'], number=tags.get('raceway:corner_number'), nodes=(first, len(ids) - 1)))
        assert ids[0] == ids[-1]
        return ids, corners

    def pit_lane(self):
        way = self.ways[PIT_LANE]
        assert way['tags']['name'] == 'Pit Lane' and way['tags']['oneway'] == 'yes'
        return way['nodes']

    def outline(self, way):
        ids = self.ways[way]['nodes']
        assert ids[0] == ids[-1]
        return self.utm(ids)
