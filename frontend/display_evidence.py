"""Bounded observations of the delivered model for the UI operator."""
from collections import Counter
import math


def surface_orientations(mesh):
    """Unoriented surface normals and acute angles of sampled triangle planes."""
    points, indices = mesh['points'], mesh.get('triangles', [])
    total = len(indices) // 3
    n = min(4096, total)
    groups = {}
    for j in range(n):
        k = 3 * (j * (total-1) // max(1, n-1))
        a, b, c = (points[i] for i in indices[k:k+3])
        u, v = ([p[i]-a[i] for i in range(3)] for p in (b, c))
        normal = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
        area = math.hypot(*normal)
        if not area:
            continue
        sign = 1 if normal[max(range(3), key=lambda i: abs(normal[i]))] > 0 else -1
        unit = [sign*x/area for x in normal]
        key = tuple(round(x, 3) for x in unit)
        group = groups.setdefault(key, [0., unit])
        group[0] += area
    ranked = sorted(groups.values(), key=lambda item: item[0], reverse=True)[:5]
    normals = [item[1] for item in ranked]
    pairs = []
    for i, normal in enumerate(normals):
        for j, other in enumerate(normals[:i]):
            cos = min(1., abs(sum(a*b for a, b in zip(normal, other))))
            pair = {'planes': [j, i], 'degrees': round(math.degrees(math.acos(cos)), 4)}
            edge = [normal[1]*other[2]-normal[2]*other[1],
                    normal[2]*other[0]-normal[0]*other[2],
                    normal[0]*other[1]-normal[1]*other[0]]
            length = math.hypot(*edge)
            if length > 1e-8:
                direction = [v/length for v in edge]
                pair['intersectionDirection'] = [round(v, 6) for v in direction]
                axis = max(range(3), key=lambda k: abs(direction[k]))
                if abs(direction[axis]) > .999999:
                    pair['anglePreservingPlane'] = ('yz', 'xz', 'xy')[axis]
            pairs.append(pair)
    return {'sampledTriangles': n, 'normalsBySampledArea': normals, 'acutePlaneAngles': pairs}


def display_evidence(bundle, time=None):
    task, data = bundle['task'], bundle['data']
    frames = data.get('frames') or []
    frame = min(frames, key=lambda f: abs(f['time'] - time)) if frames and isinstance(time, (int, float)) else frames[-1] if frames else {}
    mesh = data.get('mesh') or data.get('meshes', {}).get(frame.get('mesh')) or {}
    result = {'representation': task.get('geometry') or task.get('shape'),
              'frameCount': len(frames), 'sampleTime': frame.get('time')}
    if frames:
        result['savedInterval'] = [frames[0]['time'], frames[-1]['time']]
    if type(task.get('cells')) is int:
        result['solverCellCount'] = task['cells']
    if mesh.get('reconstruction'):
        result['displayReconstruction'] = mesh['reconstruction']
    if mesh.get('wedgeGeometry'):
        result['boundaryGeometry'] = mesh['wedgeGeometry']
    points = mesh.get('points') or []
    if points:
        result['vertexCount'] = len(points)
        result['surfaceOrientations'] = surface_orientations(mesh)
        bounds = [(min(p[k] for p in points), max(p[k] for p in points)) for k in range(3)]
        spans = [hi-lo for lo, hi in bounds]
        result['bounds'] = dict(zip('xyz', bounds))
        result['span'] = dict(zip('xyz', spans))
        count = min(4096, len(points))
        sample = [points[i*(len(points)-1)//max(1, count-1)] for i in range(count)]
        projections = {}
        for a, b in ((0, 1), (0, 2), (1, 2)):
            grid = [['.' for _ in range(21)] for _ in range(9)]
            for p in sample:
                x = round(20*(p[a]-bounds[a][0])/spans[a]) if spans[a] else 10
                y = round(8*(p[b]-bounds[b][0])/spans[b]) if spans[b] else 4
                grid[8-y][x] = '#'
            projections['xyz'[a]+'xyz'[b]] = [''.join(row) for row in grid]
        result['projectedVertices'] = {'samples': count, 'planes': projections,
            'legend': '# = sampled vertex; each axis normalized separately. Read span for physical proportions. Empty bins do not establish voids.'}
    elif data.get('r'):
        result['sampleCoordinate'] = {'axis': task.get('profileAxis'), 'range': [min(data['r']), max(data['r'])], 'count': len(data['r'])}
    result['fields'] = {}
    for key, values in list(frame.get('fields', {}).items())[:16]:
        if not values:
            continue
        # Keep small sets exact. Continuous fields need only their full range.
        levels = Counter()
        for value in values:
            levels[value] += 1
            if len(levels) > 6:
                break
        stat = {'range': [min(values), max(values)]}
        if len(levels) <= 6:
            stat['distinctLevels'] = [{'value': v, 'cells': n} for v, n in sorted(levels.items())]
        result['fields'][key] = stat
    return result

def time_coverage(case, fields, frames):
    """Compare the selected export with native files, including legacy exports."""
    from export_case import result_api

    selectors = [field.get('selector') for field in fields]
    if not case.is_dir() or not selectors or not all(isinstance(s, str) and s for s in selectors):
        return None
    names = list(dict.fromkeys(selector.partition(':')[0] for selector in selectors))
    try:
        saved = result_api.common_field_times(case, names)
    except (OSError, ValueError):
        return None
    exported = {frame['time'] for frame in frames}
    missing = [t for t in saved if float(t) not in exported]
    return {'fields': names, 'commonSavedFrames': len(saved), 'exportedFrames': len(frames),
            'includesZeroOnDisk': any(float(t) == 0 for t in saved),
            'unexportedCount': len(missing), 'unexportedTimeExamples': missing[:8]}


def saved_timeline(case, fields, frames):
    import json
    from pathlib import Path
    coverage = time_coverage(case, fields, frames)
    if coverage is None:
        return None
    try:
        receipt = json.loads((case / '.mandifuel-execution.json').read_text())
        steps = receipt.get('solver_steps')
        if (receipt.get('status') == 'completed' and receipt.get('result_root')
                and Path(receipt['result_root']).resolve() == case.resolve()
                and type(steps) is int and steps >= 0):
            coverage['solverSteps'] = steps
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    return coverage
